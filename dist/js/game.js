// Game controller: owns the chess.js position, turn flow, AI scheduling, move classification
// and game-over detection. UI and character systems subscribe to its events.
import { Chess } from '../vendor/chess.js';
import { isMateScore } from './chess-engine.js';
import { fallbackSearch } from './fallback-ai.js';

const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Classical odds games: the engine's side starts without a piece. The engine itself still
 *  plays at full strength — only the starting position changes. */
export function oddsFen(odds, aiColor) {
  if (!odds || odds === 'none') return null;
  const parts = START_FEN.split(' ');
  const ranks = parts[0].split('/');
  const idx = aiColor === 'b' ? 0 : 7;
  const r = ranks[idx].split('');
  if (odds === 'n') r[1] = '1';
  if (odds === 'r') { r[0] = '1'; parts[2] = parts[2].replace(aiColor === 'b' ? 'q' : 'Q', ''); }
  if (odds === 'q') r[3] = '1';
  ranks[idx] = r.join('').replace(/1+/g, m => String(m.length));
  parts[0] = ranks.join('/');
  if (!parts[2]) parts[2] = '-';
  return parts.join(' ');
}

export class Game {
  constructor(engine, settings) {
    this.engine = engine;
    this.settings = settings;
    this.chess = new Chess();
    this.listeners = new Map();
    this.playerColor = 'w';
    this.status = 'idle'; // idle | playing | over
    this.result = null;
    this.aiThinking = false;
    this.token = 0; // increments to invalidate any pending AI work
    this.evals = []; // per ply index: AI-perspective eval expected after that ply (best play)
    this.pendingClassify = null;
    this.fallbackMode = false;
    this.aiMovesPlayed = 0;
  }

  on(evt, fn) { (this.listeners.get(evt) || this.listeners.set(evt, new Set()).get(evt)).add(fn); }
  emit(evt, data) { (this.listeners.get(evt) || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }

  get aiColor() { return this.playerColor === 'w' ? 'b' : 'w'; }
  get isPlayerTurn() { return this.status === 'playing' && !this.aiThinking && this.chess.turn() === this.playerColor; }

  async newGame(playerColor = 'w', odds = 'none') {
    this.token++;
    this.aiThinking = false;
    await this.engine.cancel().catch(() => { });
    // If a previous engine failure forced the fallback AI, try to bring Stockfish back.
    if (this.fallbackMode) {
      try { await this.engine.restart(); this.fallbackMode = false; this.emit('engineRecovered', {}); } catch { }
    }
    this.playerColor = playerColor;
    this.odds = odds || 'none';
    this.startFen = oddsFen(this.odds, this.aiColor);
    this.chess = this.startFen ? new Chess(this.startFen) : new Chess();
    this.status = 'playing';
    this.result = null;
    this.evals = [];
    this.pendingClassify = null;
    this.aiMovesPlayed = 0;
    this.match = this._newMatchStats(true);
    this.engine.newGame().catch(() => { });
    this.emit('reset', { playerColor });
  }

  _newMatchStats(rewardable) {
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      rewardable, odds: this.odds || 'none', undos: 0, playerMoves: 0,
      brilliant: 0, great: 0, blunders: 0, maxAiEval: -Infinity, startedAt: Date.now(),
    };
  }

  /** Load a custom position (used by the test-suite / dev tools). Never earns affection. */
  loadPosition(fen) {
    this.token++;
    this.aiThinking = false;
    this.chess = new Chess(fen);
    this.startFen = fen;
    this.match = this._newMatchStats(false);
    this.status = 'playing'; this.result = null; this.evals = []; this.pendingClassify = null;
    this.emit('reset', { playerColor: this.playerColor });
    if (!this._checkGameOver() && this.chess.turn() === this.aiColor) this._scheduleAI(300);
  }

  /** Begin play (called after intro). If the AI has white, it moves first. */
  start() {
    if (this.status === 'playing' && this.chess.turn() === this.aiColor) this._scheduleAI(700);
  }

  legalMovesFrom(square) {
    if (!this.isPlayerTurn) return [];
    return this.chess.moves({ square, verbose: true });
  }

  needsPromotion(from, to) {
    return this.legalMovesFrom(from).some(m => m.to === to && m.promotion);
  }

  /** Attempt a player move. Returns the move object or null when illegal / not allowed. */
  playerMove(from, to, promotion) {
    if (!this.isPlayerTurn) return null;
    const legal = this.chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!legal.length) return null;
    if (legal[0].promotion && !promotion) return null;
    const before = this._materialSnapshot();
    let move;
    try { move = this.chess.move({ from, to, promotion: legal[0].promotion ? promotion : undefined }); }
    catch { return null; }
    if (!move) return null;
    const ply = this.chess.history().length;
    const info = this._moveInfo(move, 'player', before);
    if (this.match) this.match.playerMoves++;
    // Classification is resolved once the engine has looked at the new position.
    const prevEval = this.evals[ply - 1];
    this.pendingClassify = { ply, move, info, prevEval, done: false, token: this.token };
    this.emit('move', info);
    if (!this._checkGameOver()) this._scheduleAI(this.settings.get('reactionDelay') ?? 650);
    return move;
  }

  _materialSnapshot() {
    let w = 0, b = 0;
    for (const row of this.chess.board()) for (const p of row) if (p) { if (p.color === 'w') w += VALUES[p.type]; else b += VALUES[p.type]; }
    return { w, b };
  }

  _moveInfo(move, by, before) {
    const chess = this.chess;
    const info = {
      by, move, san: move.san, color: move.color,
      captured: move.captured || null,
      capturedValue: move.captured ? VALUES[move.captured] : 0,
      promotion: move.promotion || null,
      castle: move.flags.includes('k') || move.flags.includes('q'),
      enPassant: move.flags.includes('e'),
      check: chess.inCheck(),
      mate: chess.isCheckmate(),
      ply: chess.history().length,
      fen: chess.fen(),
    };
    // Is the moved piece now hanging (attacked and undefended / attacked by a cheaper piece)?
    const opp = move.color === 'w' ? 'b' : 'w';
    const attackers = chess.attackers(move.to, opp);
    const defenders = chess.attackers(move.to, move.color);
    const pieceVal = VALUES[move.promotion || move.piece];
    let cheapestAttacker = Infinity;
    for (const sq of attackers) { const p = chess.get(sq); if (p) cheapestAttacker = Math.min(cheapestAttacker, VALUES[p.type] || 10000); }
    info.hanging = attackers.length > 0 && (defenders.length === 0 || cheapestAttacker < pieceVal);
    info.sacrifice = info.hanging && pieceVal >= 300 && pieceVal > info.capturedValue + 50;
    return info;
  }

  _scheduleAI(delay) {
    const token = this.token;
    this.aiThinking = true;
    this.emit('aiQueued', {});
    setTimeout(() => { if (token === this.token) this._runAI(token); }, delay);
  }

  async _runAI(token) {
    if (this.status !== 'playing' || this.chess.turn() !== this.aiColor) { this.aiThinking = false; return; }
    this.emit('thinkStart', {});
    const t0 = performance.now();
    const history = this.chess.history({ verbose: true });
    const moves = history.map(m => m.from + m.to + (m.promotion || ''));
    const variety = this.settings.get('openingVariety') && this.aiMovesPlayed < 6 && history.length < 14;
    const movetime = this.settings.get('thinkTime') * 1000;
    let result = null;
    try {
      if (this.fallbackMode) throw new Error('fallback');
      result = await this.engine.search({
        startFen: this.startFen, moves, movetime,
        multipv: variety ? 4 : 1,
        onInfo: (info) => { if (token === this.token) this._onEngineInfo(info, token); },
      });
    } catch (err) {
      if (token !== this.token) return;
      console.warn('[game] engine failed, using fallback', err);
      if (!this.fallbackMode) { this.fallbackMode = true; this.emit('engineFallback', { error: String(err) }); }
      result = { bestmove: fallbackSearch(this.chess), lines: [], depth: 0 };
    }
    if (token !== this.token || this.status !== 'playing' || !result || result.cancelled) return;

    // Make sure a pending classification is resolved with the final evaluation.
    if (result.lines[0]) this._onEngineInfo({ ...result.lines[0], final: true }, token);

    let choice = result.bestmove;
    let chosenLine = result.lines[0];
    if (variety && result.lines.length > 1) {
      // Opening variety: pick among moves the engine itself rates as (nearly) equally good.
      const best = result.lines[0].score;
      const pool = result.lines.filter(l => !isMateScore(best) && l.depth >= result.lines[0].depth - 1 && best - l.score <= 18);
      if (pool.length > 1) { chosenLine = pool[Math.floor(Math.random() * pool.length)]; choice = chosenLine.move; }
    }

    // Keep the "thinking" animation readable even when the engine answers instantly.
    const elapsed = performance.now() - t0;
    if (elapsed < 900) await new Promise(r => setTimeout(r, 900 - elapsed));
    if (token !== this.token || this.status !== 'playing') return;

    let move = this._applyUci(choice);
    if (!move && choice !== result.bestmove) move = this._applyUci(result.bestmove);
    if (!move) {
      console.error('[game] engine returned an illegal move:', choice);
      move = this._applyUci(fallbackSearch(this.chess));
      if (!move) { this.aiThinking = false; this._checkGameOver(true); return; }
    }
    // Expected AI-perspective eval after its move = score of the line it played.
    const ply = this.chess.history().length;
    if (chosenLine) {
      this.evals[ply] = chosenLine.score;
      if (this.match) this.match.maxAiEval = Math.max(this.match.maxAiEval, chosenLine.score);
    }
    this.aiMovesPlayed++;
    this.aiThinking = false;
    this.emit('thinkEnd', {});
    this.emit('move', this._lastInfo);
    this._checkGameOver();
  }

  _applyUci(uci) {
    if (!uci || uci.length < 4) return null;
    const before = this._materialSnapshot();
    try {
      const move = this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
      if (move) this._lastInfo = this._moveInfo(move, 'ai', before);
      return move;
    } catch { return null; }
  }

  _onEngineInfo(info, token) {
    const pc = this.pendingClassify;
    if (!pc || pc.done || pc.token !== token) return;
    if (!info.final && info.depth < 14) return;
    pc.done = true;
    const after = info.score; // AI perspective, AI to move
    // before the player's move, AI perspective (unknown for an odds game's first move)
    const prev = pc.prevEval ?? (this.odds && this.odds !== 'none' ? null : -30);
    if (prev === null) { pc.done = true; return; }
    const clamp = (v) => Math.max(-1500, Math.min(1500, v));
    let loss = clamp(after) - clamp(prev); // how much the player's move gained the AI
    const playerMatedSoon = isMateScore(after) && after > 0 && !(isMateScore(prev) && prev > 0);
    const playerFoundMate = isMateScore(after) && after < 0 && !(isMateScore(prev) && prev < 0);
    let quality = 'good';
    const alreadyLost = prev > 900; // player was already lost; don't nitpick
    if (playerFoundMate) quality = 'brilliant';
    else if (playerMatedSoon) quality = 'blunder';
    else if (!alreadyLost && loss >= 250) quality = 'blunder';
    else if (!alreadyLost && loss >= 120) quality = 'mistake';
    else if (!alreadyLost && loss >= 60) quality = 'inaccuracy';
    else if (pc.info.sacrifice && loss <= 25 && after < 150) quality = 'brilliant';
    else if (loss <= -90 && prev > -600) quality = 'great';
    if (this.match) {
      if (quality === 'brilliant') this.match.brilliant++;
      if (quality === 'great') this.match.great++;
      if (quality === 'blunder') this.match.blunders++;
    }
    this.emit('classify', { quality, loss, after, prev, info: pc.info });
  }

  _checkGameOver(forceDraw = false) {
    const c = this.chess;
    let result = null;
    if (c.isCheckmate()) {
      const loser = c.turn();
      result = { winner: loser === 'w' ? 'b' : 'w', reason: 'checkmate' };
    } else if (c.isStalemate()) result = { winner: null, reason: 'stalemate' };
    else if (c.isInsufficientMaterial()) result = { winner: null, reason: 'insufficient material' };
    else if (c.isThreefoldRepetition()) result = { winner: null, reason: 'threefold repetition' };
    else if (c.isDrawByFiftyMoves()) result = { winner: null, reason: 'fifty-move rule' };
    else if (forceDraw || c.isDraw()) result = { winner: null, reason: 'draw' };
    if (result) { this._finish(result); return true; }
    return false;
  }

  _finish(result) {
    this.token++;
    this.aiThinking = false;
    this.engine.cancel().catch(() => { });
    this.status = 'over';
    result.playerWon = result.winner === this.playerColor;
    result.aiWon = result.winner === this.aiColor;
    result.match = this.match ? { ...this.match } : null;
    this.result = result;
    this.emit('gameOver', result);
  }

  resign() {
    if (this.status !== 'playing') return;
    this._finish({ winner: this.aiColor, reason: 'resignation' });
  }

  canUndo() {
    if (this.status !== 'playing') return false;
    const h = this.chess.history().length;
    // Need at least one player move on the board.
    return this.playerColor === 'w' ? h >= 1 : h >= 2;
  }

  /** Take back the player's last move (and the AI reply, if any). */
  async undo() {
    if (!this.canUndo()) return false;
    this.token++;
    const wasThinking = this.aiThinking;
    this.aiThinking = false;
    this.pendingClassify = null;
    await this.engine.cancel().catch(() => { });
    // Undo until it's the player's turn with one player move removed.
    if (this.chess.turn() === this.playerColor) this.chess.undo(); // AI reply
    this.chess.undo(); // player's move
    if (this.match) { this.match.undos++; this.match.playerMoves = Math.max(0, this.match.playerMoves - 1); }
    this.evals.length = Math.min(this.evals.length, this.chess.history().length + 1);
    this.emit('undo', { wasThinking });
    return true;
  }

  /** Stop everything (used when returning to the title screen). */
  async abort() {
    this.token++;
    this.aiThinking = false;
    this.status = 'idle';
    await this.engine.cancel().catch(() => { });
  }
}
