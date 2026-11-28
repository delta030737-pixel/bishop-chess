// Persistent settings (localStorage), with safe fallbacks when storage is unavailable.
const KEY = 'maids-challenge-settings-v1';
const DEFAULTS = {
  sfx: true, sfxVolume: 0.7,
  music: true, musicVolume: 0.45,
  thinkTime: 6,            // seconds of engine search per move (full strength at every setting)
  openingVariety: true,    // choose among engine-equal moves in the opening
  playerColor: 'w',        // 'w' | 'b' | 'random'
  showLegal: true,
  showCoords: true,
  textSpeed: 26,           // ms per character, 0 = instant
  reducedMotion: false,
  reactionDelay: 650,
  odds: 'none',            // handicap: 'none' | 'n' | 'r' | 'q' (Bishop starts without that piece)
  partnerTerm: 'neutral',  // how Bishop refers to you once married: 'husband' | 'wife' | 'neutral'
  language: 'en',
};

export class Settings {
  constructor() {
    this.values = { ...DEFAULTS };
    this.listeners = new Set();
    try { const raw = localStorage.getItem(KEY); if (raw) Object.assign(this.values, JSON.parse(raw)); } catch { }
    if (matchMedia?.('(prefers-reduced-motion: reduce)').matches && !this._hasStored('reducedMotion')) this.values.reducedMotion = true;
  }
  _hasStored(k) { try { return k in JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return false; } }
  get(k) { return this.values[k]; }
  set(k, v) {
    this.values[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch { }
    this.listeners.forEach(fn => fn(k, v));
  }
  onChange(fn) { this.listeners.add(fn); }
  /** Merge imported values, keeping only known keys with the right type. */
  importValues(obj) {
    for (const [k, v] of Object.entries(obj || {})) if (k in DEFAULTS && typeof v === typeof DEFAULTS[k]) this.values[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch { }
  }
}
