// Stockfish 19 (WebAssembly) wrapper running in a Web Worker.
// - Picks the strongest build the browser can run (full NNUE if present, multi-threaded if
//   the page is cross-origin isolated, otherwise the single-threaded lite build).
// - Queues searches so a new "go" is never sent while an old search is still running.
// - Cancels cleanly (stop + discard result) and recovers from crashes / timeouts.

const BUILDS = [
  // name, script, needsThreads, isFull
  { id: 'full-mt', file: 'stockfish-19.js', threads: true, full: true, label: 'Stockfish 19 · NNUE · multi-thread' },
  { id: 'lite-mt', file: 'stockfish-19-lite.js', threads: true, full: false, label: 'Stockfish 19 · lite NNUE · multi-thread' },
  { id: 'full-st', file: 'stockfish-19-single.js', threads: false, full: true, label: 'Stockfish 19 · NNUE' },
  { id: 'lite-st', file: 'stockfish-19-lite-single.js', threads: false, full: false, label: 'Stockfish 19 · lite NNUE' },
];

const MATE_BASE = 100000;

export function scoreToCp(info) {
  // Converts a UCI score into centipawns from the side-to-move's perspective.
  if (!info) return 0;
  if (info.mate != null) {
    const m = info.mate;
    if (m === 0) return -MATE_BASE; // side to move is mated
    return m > 0 ? MATE_BASE - m * 10 : -MATE_BASE - m * 10;
  }
  return info.cp ?? 0;
}
export function isMateScore(cp) { return Math.abs(cp) > MATE_BASE / 2; }

export class ChessEngine {
  constructor(basePath = 'engine/') {
    this.basePath = basePath;
    this.worker = null;
    this.state = 'idle'; // idle | loading | ready | error
    this.build = null;
    this.threads = 1;
    this.listeners = new Map();
    this._lineHandlers = new Set();
    this._current = null; // active search
    this._queue = Promise.resolve();
    this._initPromise = null;
  }

  on(evt, fn) { (this.listeners.get(evt) || this.listeners.set(evt, new Set()).get(evt)).add(fn); return () => this.listeners.get(evt).delete(fn); }
  emit(evt, data) { (this.listeners.get(evt) || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }

  init() {
    if (!this._initPromise) this._initPromise = this._init().catch(err => { this._initPromise = null; throw err; });
    return this._initPromise;
  }

  async _init() {
    this.state = 'loading';
    this.emit('status', { state: 'loading' });
    const canThread = typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated === true;
    let manifest = {};
    try { const r = await fetch(this.basePath + 'manifest.json', { cache: 'no-store' }); if (r.ok) manifest = await r.json(); } catch { }
    const candidates = BUILDS.filter(b => (canThread || !b.threads) && (!b.full || manifest.full));
    let lastErr = null;
    for (const b of candidates) {
      try {
        await this._start(b);
        this.state = 'ready';
        this.emit('status', { state: 'ready', label: this.label });
        return;
      } catch (e) {
        lastErr = e;
        console.warn('[engine] build failed:', b.id, e);
        this._kill();
      }
    }
    this.state = 'error';
    this.emit('status', { state: 'error', error: String(lastErr) });
    throw lastErr || new Error('No engine build could be started');
  }

  get label() {
    if (!this.build) return 'Stockfish 19';
    return this.build.label + (this.threads > 1 ? ` (${this.threads} threads)` : '');
  }

  _start(build) {
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = new Worker(this.basePath + build.file);
      } catch (e) { reject(e); return; }
      this.worker = worker;
      this.build = build;
      const timeout = setTimeout(() => reject(new Error('Engine startup timed out')), build.full ? 180000 : 30000);
      worker.onmessage = (e) => this._onLine(String(e.data));
      worker.onerror = (e) => {
        clearTimeout(timeout);
        const err = new Error('Engine worker error: ' + (e.message || 'unknown'));
        if (this.state === 'ready') this._crash(err); else reject(err);
      };
      this._waitFor(l => l === 'uciok').then(async () => {
        const hc = navigator.hardwareConcurrency || 2;
        this.threads = build.threads ? Math.max(1, Math.min(hc - 1, 16)) : 1;
        if (build.threads) this._send(`setoption name Threads value ${this.threads}`);
        // Hash: larger table = stronger. Keep within what WASM memory comfortably allows.
        // Phones/tablets get a smaller table (iOS Safari is strict about WASM memory).
        const touch = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
        const hash = build.threads ? Math.min(512, 64 * this.threads) : (touch ? 32 : 128);
        this._send(`setoption name Hash value ${hash}`);
        this._send('setoption name Skill Level value 20'); // full strength, never weakened
        this._send('setoption name UCI_LimitStrength value false');
        this._send('setoption name Move Overhead value 30');
        this._send('isready');
        await this._waitFor(l => l === 'readyok');
        clearTimeout(timeout);
        resolve();
      });
      this._send('uci');
    });
  }

  _send(cmd) { if (this.worker) this.worker.postMessage(cmd); }

  _onLine(line) {
    for (const h of [...this._lineHandlers]) h(line);
  }

  _waitFor(pred) {
    return new Promise(res => {
      const h = (l) => { if (pred(l)) { this._lineHandlers.delete(h); res(l); } };
      this._lineHandlers.add(h);
    });
  }

  _kill() {
    if (this.worker) { try { this.worker.terminate(); } catch { } }
    this.worker = null;
    this._lineHandlers.clear();
  }

  _crash(err) {
    console.error('[engine] crashed', err);
    const cur = this._current;
    this._kill();
    this.state = 'error';
    this._initPromise = null;
    this.emit('status', { state: 'error', error: String(err) });
    if (cur) cur.reject(err);
  }

  /** Reset engine state between games. Runs through the same queue as searches so a
   *  'ucinewgame' can never interleave with an in-flight 'go'. */
  async newGame() {
    await this.cancel();
    const run = async () => {
      await this.init();
      this._send('ucinewgame');
      this._send('isready');
      await this._waitFor(l => l === 'readyok');
    };
    const prom = this._queue.then(run, run);
    this._queue = prom.catch(() => { });
    return prom;
  }

  /**
   * Search a position.
   * @param {object} p { startFen, moves: string[] (uci), movetime, multipv, onInfo }
   * @returns Promise<{bestmove, lines:[{move, cp, depth, pv}], depth, cancelled}>
   */
  search(p) {
    const run = async () => {
      await this.init();
      return this._search(p);
    };
    // Chain onto the queue so only one search is ever active.
    const prom = this._queue.then(run, run);
    this._queue = prom.catch(() => { });
    return prom;
  }

  _search({ startFen, moves = [], movetime = 5000, multipv = 1, onInfo }) {
    return new Promise((resolve, reject) => {
      const lines = new Map();
      let depthReached = 0;
      const job = { cancelled: false, resolve, reject, done: false };
      this._current = job;

      const finish = (result) => {
        if (job.done) return;
        job.done = true;
        clearTimeout(watchdog); clearTimeout(hardKill);
        this._lineHandlers.delete(handler);
        if (this._current === job) this._current = null;
        resolve(result);
      };

      const handler = (line) => {
        if (line.startsWith('info ') && line.includes(' pv ')) {
          const d = /\bdepth (\d+)/.exec(line); const mp = /\bmultipv (\d+)/.exec(line);
          const cp = /\bscore cp (-?\d+)/.exec(line); const mate = /\bscore mate (-?\d+)/.exec(line);
          if (/\b(lowerbound|upperbound)\b/.test(line)) return;
          const pv = line.split(' pv ')[1].trim().split(/\s+/);
          const idx = mp ? +mp[1] : 1;
          const info = { depth: d ? +d[1] : 0, cp: cp ? +cp[1] : null, mate: mate ? +mate[1] : null, pv, move: pv[0], multipv: idx };
          info.score = scoreToCp(info);
          lines.set(idx, info);
          if (idx === 1) {
            depthReached = info.depth;
            if (!job.cancelled && onInfo) onInfo(info);
          }
        } else if (line.startsWith('bestmove')) {
          const best = line.split(/\s+/)[1];
          const sorted = [...lines.values()].sort((a, b) => a.multipv - b.multipv);
          finish({ bestmove: best && best !== '(none)' ? best : null, lines: sorted, depth: depthReached, cancelled: job.cancelled });
        }
      };
      this._lineHandlers.add(handler);

      // Watchdog: if no bestmove arrives well after the time budget, force stop, then restart.
      const watchdog = setTimeout(() => { this._send('stop'); }, movetime + 8000);
      const hardKill = setTimeout(() => {
        if (!job.done) {
          const err = new Error('Engine did not respond');
          this._lineHandlers.delete(handler);
          job.done = true;
          if (this._current === job) this._current = null;
          this._crash(err);
          reject(err);
        }
      }, movetime + 15000);
      job.stop = () => { job.cancelled = true; this._send('stop'); };

      this._send(`setoption name MultiPV value ${multipv}`);
      const pos = startFen ? `position fen ${startFen}` : 'position startpos';
      this._send(moves.length ? `${pos} moves ${moves.join(' ')}` : pos);
      this._send(`go movetime ${Math.max(100, movetime | 0)}`);
    });
  }

  /** Stop the active search and discard its result. Resolves once the engine is idle again. */
  async cancel() {
    const job = this._current;
    if (job && !job.done) {
      job.stop();
      await this._queue;
    }
  }

  async restart() {
    this._kill();
    this.state = 'idle';
    this._initPromise = null;
    this._queue = Promise.resolve();
    return this.init();
  }
}
