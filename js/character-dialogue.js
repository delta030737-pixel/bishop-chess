// Bishop's dialogue box: stage-aware line selection (prefers unseen lines, never repeats a
// recent one), placeholder filling, typewriter text and anti-spam cooldowns.
// Line text lives in js/i18n/<lang>.js; recent/seen ids are persisted in the relationship save.
import en from './i18n/en.js';

export const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const LANGS = { en };

export class Dialogue {
  constructor(textEl, boxEl, settings, relationship) {
    this.textEl = textEl; this.boxEl = boxEl; this.settings = settings; this.rel = relationship;
    this.strings = LANGS[settings.get('language')] || en;
    this.lastAt = 0; this.lastByKey = new Map();
    this.typing = null;
  }

  get stage() { return this.rel ? this.rel.stage : 1; }

  /** Variants for a key at a stage: exact stage, else the nearest lower stage that has lines. */
  pool(key, stage = this.stage) {
    const entry = this.strings.lines[key];
    if (!entry) return { lines: [], stage: 0 };
    for (let s = stage; s >= 1; s--) if (entry[s]?.length) return { lines: entry[s], stage: s };
    return { lines: [], stage: 0 };
  }
  has(key, stage = this.stage) { const e = this.strings.lines[key]; return !!(e && e[stage]?.length); }

  fill(text, vars = {}) {
    const st = this.stage;
    const terms = this.strings.terms[st] || this.strings.terms[4];
    const term = terms[Math.floor(Math.random() * terms.length)];
    const spouse = this.strings.spouse[this.settings.get('partnerTerm')] || this.strings.spouse.neutral;
    const all = { term, spouse, ...vars };
    return text.replace(/\{(\w+)\}/g, (_, k) => {
      const lower = k[0].toLowerCase() + k.slice(1);
      let v = all[k] ?? all[lower];
      if (v == null) return '';
      v = String(v);
      return k[0] === k[0].toUpperCase() && k[0] !== k[0].toLowerCase() ? v[0].toUpperCase() + v.slice(1) : v;
    });
  }

  /** Pick a line id + text: unseen first, never one of the recently used ones. */
  pick(key, vars = {}, stage = this.stage) {
    const { lines, stage: s } = this.pool(key, stage);
    if (!lines.length) return null;
    const mem = this.rel?.data.dialogue || { recent: [], seen: {} };
    const ids = lines.map((_, i) => `${key}:${s}:${i}`);
    let cands = ids.filter(id => !mem.recent.includes(id));
    if (!cands.length) cands = ids.filter(id => id !== mem.recent[mem.recent.length - 1]);
    if (!cands.length) cands = ids;
    const minSeen = Math.min(...cands.map(id => mem.seen[id] || 0));
    const fresh = cands.filter(id => (mem.seen[id] || 0) === minSeen);
    const id = fresh[Math.floor(Math.random() * fresh.length)];
    mem.recent.push(id); if (mem.recent.length > 40) mem.recent.shift();
    mem.seen[id] = (mem.seen[id] || 0) + 1;
    if (this.rel) { clearTimeout(this._saveT); this._saveT = setTimeout(() => this.rel.save(), 800); }
    return { id, text: this.fill(lines[+id.split(':')[2]], vars) };
  }

  /**
   * Say a line. priority: 0 = chatter (respects cooldowns), 1 = event, 2 = important (always).
   */
  say(key, { vars, priority = 1, chance = 1, cooldown = 0 } = {}) {
    if (Math.random() > chance) return false;
    const now = performance.now();
    const gap = priority >= 2 ? 0 : priority === 1 ? 1500 : 4500;
    if (now - this.lastAt < gap) return false;
    if (cooldown && now - (this.lastByKey.get(key) || -1e9) < cooldown) return false;
    const line = this.pick(key, vars); if (!line) return false;
    this.lastAt = now; this.lastByKey.set(key, now);
    this.lastKey = key;
    this.lastText = line.text;
    this.show(line.text);
    return true;
  }

  show(text) {
    clearInterval(this.typing);
    this.boxEl.classList.remove('pop'); void this.boxEl.offsetWidth; this.boxEl.classList.add('pop');
    this.boxEl.classList.toggle('long', text.length > 64);
    this.boxEl.classList.toggle('very-long', text.length > 104);
    const speed = this.settings.get('textSpeed'); // ms per char, 0 = instant
    if (!speed) { this.textEl.textContent = text; return; }
    let i = 0; this.textEl.textContent = '';
    this.boxEl.classList.add('typing');
    this.typing = setInterval(() => {
      i++;
      this.textEl.textContent = text.slice(0, i);
      if (i >= text.length) { clearInterval(this.typing); this.boxEl.classList.remove('typing'); }
    }, speed);
  }

  clear() { clearInterval(this.typing); this.textEl.textContent = ''; }
}
