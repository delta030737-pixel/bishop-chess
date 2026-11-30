// Bishop's relationship progression: affection points, five stages, match rewards,
// milestones, statistics and a versioned, validated localStorage save.
//
// Rules (see README "Relationship"):
//  - Affection 0–1000, never decreases through play.
//  - A match can be rewarded once (by match id). Abandoned / restarted games earn nothing.
//  - Losses and draws need at least MIN_MOVES player moves to count (no quick-resign farming).
//  - Stage-up events are recorded when completed and can never re-trigger.

export const SAVE_KEY = 'bishop-relationship';
export const SAVE_VERSION = 1;
export const MAX_AFFECTION = 1000;
export const STAGE_MIN = [0, 0, 100, 300, 550, 800]; // index = stage (1..5)

export const REWARD = {
  win: 100, draw: 10, loss: 5,
  winAtOdds: { none: 100, n: 100, r: 100, q: 100 }, // every win is worth +100, with or without odds
  brilliantBonus: 5, comebackBonus: 5,
  longGameBonus: 5, longGameMoves: 40,           // losses/draws: a long, hard fight
  takebackPenalty: 5,                            // wins that used take-backs (still positive)
  minMoves: 10,                                  // losses/draws shorter than this don't count
  comebackEval: 300,                             // Bishop was ahead by ≥ 3 pawns at some point
};

export function stageFor(aff) {
  let s = 1;
  for (let i = 2; i <= 5; i++) if (aff >= STAGE_MIN[i]) s = i;
  return s;
}

// Local calendar date (not UTC), so milestones and anniversaries match the player's own day.
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function defaults() {
  return {
    version: SAVE_VERSION,
    affection: 0,
    eventsSeen: [],          // stage numbers whose level-up event has been completed
    milestones: [],          // [{ id, date, stage }]
    rewarded: [],            // recent match ids already rewarded
    stats: { games: 0, wins: 0, losses: 0, draws: 0, winStreak: 0, lossStreak: 0, bestWinStreak: 0, firstPlayed: null, lastPlayed: null, lastResult: null, weddingDate: null },
    dialogue: { recent: [], seen: {} },
  };
}

const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);

/** Validate / migrate any stored object into the current schema without losing valid progress. */
export function sanitize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  // v0 (hypothetical older format): a bare number or { points }
  if (typeof raw === 'number') raw = { affection: raw };
  if (raw.points != null && raw.affection == null) raw.affection = raw.points;
  const out = d;
  out.affection = Math.max(0, Math.min(MAX_AFFECTION, Math.round(num(raw.affection))));
  const stage = stageFor(out.affection);
  out.eventsSeen = Array.isArray(raw.eventsSeen) ? [...new Set(raw.eventsSeen.filter(s => Number.isInteger(s) && s >= 2 && s <= stage))].sort() : [];
  out.milestones = Array.isArray(raw.milestones) ? raw.milestones.filter(m => m && typeof m.id === 'string').map(m => ({ id: m.id, date: typeof m.date === 'string' ? m.date : today(), stage: num(m.stage, 1) })) : [];
  out.rewarded = Array.isArray(raw.rewarded) ? raw.rewarded.filter(x => typeof x === 'string').slice(-60) : [];
  const st = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  for (const k of ['games', 'wins', 'losses', 'draws', 'winStreak', 'lossStreak', 'bestWinStreak']) out.stats[k] = Math.max(0, Math.round(num(st[k])));
  for (const k of ['firstPlayed', 'lastPlayed', 'weddingDate']) out.stats[k] = typeof st[k] === 'string' ? st[k] : null;
  out.stats.lastResult = ['win', 'loss', 'draw'].includes(st.lastResult) ? st.lastResult : null;
  const dg = raw.dialogue && typeof raw.dialogue === 'object' ? raw.dialogue : {};
  out.dialogue.recent = Array.isArray(dg.recent) ? dg.recent.filter(x => typeof x === 'string').slice(-40) : [];
  out.dialogue.seen = dg.seen && typeof dg.seen === 'object' ? Object.fromEntries(Object.entries(dg.seen).filter(([, v]) => typeof v === 'number').slice(-800)) : {};
  return out;
}

export class Relationship {
  constructor(storage = safeStorage()) {
    this.storage = storage;
    this.listeners = new Set();
    this.data = this._load();
  }

  _load() {
    let raw = null;
    try { raw = this.storage.getItem(SAVE_KEY); } catch { }
    if (!raw) return defaults();
    try { return sanitize(JSON.parse(raw)); }
    catch {
      // Corrupt save: keep a copy instead of silently destroying it, then start fresh.
      try { this.storage.setItem(SAVE_KEY + '-backup-' + Date.now(), raw); } catch { }
      return defaults();
    }
  }

  save() {
    try { this.storage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch { }
    this.listeners.forEach(fn => { try { fn(this); } catch (e) { console.error(e); } });
  }
  onChange(fn) { this.listeners.add(fn); }

  get affection() { return this.data.affection; }
  get stage() { return stageFor(this.data.affection); }
  get stats() { return this.data.stats; }
  progressInStage() {
    const s = this.stage;
    if (s === 5) return { from: STAGE_MIN[5], to: MAX_AFFECTION, pct: (this.affection - STAGE_MIN[5]) / (MAX_AFFECTION - STAGE_MIN[5]) };
    return { from: STAGE_MIN[s], to: STAGE_MIN[s + 1], pct: (this.affection - STAGE_MIN[s]) / (STAGE_MIN[s + 1] - STAGE_MIN[s]) };
  }

  /** Stage-up events that have been reached but not yet completed (in order). */
  pendingEvents() {
    const out = [];
    for (let s = 2; s <= this.stage; s++) if (!this.data.eventsSeen.includes(s)) out.push(s);
    return out;
  }

  markEventSeen(stage) {
    if (this.data.eventsSeen.includes(stage)) return false;
    this.data.eventsSeen.push(stage);
    this.data.eventsSeen.sort();
    if (stage === 5 && !this.data.stats.weddingDate) this.data.stats.weddingDate = today();
    this.addMilestone('stage-' + stage, stage);
    this.save();
    return true;
  }

  hasMilestone(id) { return this.data.milestones.some(m => m.id === id); }
  addMilestone(id, stage = this.stage) {
    if (this.hasMilestone(id)) return false;
    this.data.milestones.push({ id, date: today(), stage });
    return true;
  }

  /** Called when a match starts (records "first meeting" etc.). */
  noteMatchStart() {
    const st = this.data.stats;
    if (!st.firstPlayed) st.firstPlayed = today();
    this.addMilestone('first-meeting', 1);
    this.save();
  }

  /**
   * Compute the affection reward for a finished match (pure; does not save).
   * match: { result:'win'|'loss'|'draw', reason, playerMoves, undos, brilliant, maxAiEval, odds, rewardable, id }
   */
  computeReward(m) {
    const items = [];
    if (!m || !m.rewardable) return { total: 0, items: [{ key: 'practice', amount: 0 }], counted: false };
    if (m.result !== 'win' && m.playerMoves < REWARD.minMoves) return { total: 0, items: [{ key: 'tooShort', amount: 0 }], counted: false };
    if (m.result === 'win') {
      items.push({ key: m.odds && m.odds !== 'none' ? 'winOdds' : 'win', amount: REWARD.winAtOdds[m.odds || 'none'] ?? REWARD.win });
      if (m.undos > 0) items.push({ key: 'takebacks', amount: -REWARD.takebackPenalty });
      else {
        if (m.brilliant > 0) items.push({ key: 'brilliant', amount: REWARD.brilliantBonus });
        if (m.maxAiEval >= REWARD.comebackEval) items.push({ key: 'comeback', amount: REWARD.comebackBonus });
      }
    } else {
      items.push({ key: m.result, amount: m.result === 'draw' ? REWARD.draw : REWARD.loss });
      if (m.playerMoves >= REWARD.longGameMoves) items.push({ key: 'longGame', amount: REWARD.longGameBonus });
    }
    const total = Math.max(0, items.reduce((a, b) => a + b.amount, 0));
    return { total, items, counted: true };
  }

  /** Apply a finished match exactly once. Returns a summary for the UI. */
  recordMatch(m) {
    const before = this.affection, stageBefore = this.stage;
    if (m && m.id && this.data.rewarded.includes(m.id)) return { duplicate: true, total: 0, items: [], before, after: before, stageBefore, stageAfter: stageBefore, newStages: [] };
    const reward = this.computeReward(m);
    const st = this.data.stats;
    if (reward.counted) {
      st.games++;
      st.lastPlayed = today();
      st.lastResult = m.result;
      if (m.result === 'win') { st.wins++; st.winStreak++; st.lossStreak = 0; st.bestWinStreak = Math.max(st.bestWinStreak, st.winStreak); this.addMilestone('first-win'); }
      else if (m.result === 'loss') { st.losses++; st.lossStreak++; st.winStreak = 0; }
      else { st.draws++; st.winStreak = 0; st.lossStreak = 0; this.addMilestone('first-draw'); }
      if (m.result === 'win' && m.brilliant > 0 && !m.undos) this.addMilestone('brilliant-win');
      if (m.result === 'win' && m.maxAiEval >= REWARD.comebackEval && !m.undos) this.addMilestone('comeback-win');
      if (st.games === 10) this.addMilestone('ten-games');
      if (st.games === 50) this.addMilestone('fifty-games');
    }
    let after = Math.min(MAX_AFFECTION, before + reward.total);
    // Never skip a stage: one match can advance at most one stage, so every stage (and its
    // event) is experienced. Any excess beyond the next stage's range is not carried over.
    if (stageBefore <= 3 && after >= STAGE_MIN[stageBefore + 2]) after = STAGE_MIN[stageBefore + 2] - 1;
    reward.total = after - before;
    this.data.affection = after;
    if (m && m.id) { this.data.rewarded.push(m.id); this.data.rewarded = this.data.rewarded.slice(-60); }
    this.save();
    const stageAfter = this.stage;
    const newStages = [];
    for (let s = stageBefore + 1; s <= stageAfter; s++) newStages.push(s);
    return { ...reward, before, after: this.affection, stageBefore, stageAfter, newStages };
  }

  daysSince(dateStr) {
    if (!dateStr) return null;
    const a = new Date(dateStr + 'T00:00:00'), b = new Date(today() + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }

  // ---- save transfer (Export / Import between devices; nothing leaves the browser otherwise) ----
  exportData(settingsValues) {
    return { format: 'bishop-chess-save', version: SAVE_VERSION, exportedAt: new Date().toISOString(), relationship: this.data, settings: settingsValues || {} };
  }
  /** Validate an exported object; returns a preview or throws with a readable message. */
  static inspectImport(obj) {
    if (!obj || typeof obj !== 'object' || obj.format !== 'bishop-chess-save') throw new Error('This is not a Bishop Chess save.');
    if (typeof obj.version !== 'number' || obj.version > SAVE_VERSION) throw new Error('This save comes from a newer version of the game.');
    const data = sanitize(obj.relationship);
    return { data, settings: obj.settings && typeof obj.settings === 'object' ? obj.settings : {}, stage: stageFor(data.affection), exportedAt: obj.exportedAt };
  }
  importData(preview) {
    try { this.storage.setItem(SAVE_KEY + '-before-import-' + Date.now(), JSON.stringify(this.data)); } catch { }
    this.data = preview.data;
    this.save();
  }

  // ---- development helpers (only reachable through js/dev-tools.js) ----
  devSetAffection(v) { this.data.affection = Math.max(0, Math.min(MAX_AFFECTION, Math.round(v))); this.data.eventsSeen = this.data.eventsSeen.filter(s => s <= this.stage); this.save(); }
  devReset() { this.data = defaults(); this.save(); }
}

function safeStorage() {
  try { const k = '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; }
  catch {
    const mem = new Map();
    return { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  }
}
