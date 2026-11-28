// Centralised, priority-based animation state machine for the character.
// Timed reactions return to a context-dependent "base" state (IDLE / ATTENTIVE / THINKING),
// terminal states (VICTORY / DEFEAT / DRAW) hold until the next game starts.

export const STATES = {
  IDLE:        { prio: 0, pose: 'seated',   face: 'neutral',   loop: true, cls: 'breathe' },
  ATTENTIVE:   { prio: 1, pose: 'seated',   face: 'attentive', loop: true, cls: 'breathe lean' },
  SLEEPING:    { prio: 1, pose: 'sleep',    face: 'sleepy',    loop: true, emote: 'zzz', cls: 'breathe-slow' },
  WATCHING:    { prio: 2, pose: 'seated',   face: 'attentive', dur: 1300, cls: 'lean' },
  IMPATIENT:   { prio: 2, pose: 'seated',   face: 'puzzled',   dur: 2600, cls: 'tilt' },
  THINKING:    { prio: 3, pose: 'thinking', face: 'neutral',   loop: true, emote: 'bubble', cls: 'breathe think' },
  MOVING:      { prio: 4, pose: 'moving',   face: 'content',   dur: 700 },
  WAKING:      { prio: 4, pose: 'seated',   face: 'surprised', dur: 1300, cls: 'jolt' },
  NOD:         { prio: 1, pose: 'seated',   face: 'content',   dur: 1400, cls: 'nod' },
  CONFIDENT:   { prio: 5, pose: 'seated',   face: 'content',   dur: 2200, cls: 'hop' },
  PUZZLED:     { prio: 5, pose: 'seated',   face: 'puzzled',   dur: 2200, emote: 'question', cls: 'tilt' },
  UNIMPRESSED: { prio: 5, pose: 'seated',   face: 'sigh',      dur: 1900, next: 'SMIRK' },
  SMIRK:       { prio: 5, pose: 'cheek',    face: 'content',   dur: 1800 },
  ANNOYED:     { prio: 5, pose: 'seated',   face: 'annoyed',   dur: 2200, emote: 'anger', cls: 'shake' },
  SMUG:        { prio: 6, pose: 'cheek',    face: 'content',   dur: 2600, cls: 'hop' },
  IMPRESSED:   { prio: 6, pose: 'seated',   face: 'surprised', dur: 1900, cls: 'jolt' },
  CHECKED:     { prio: 7, pose: 'seated',   face: 'alert',     dur: 2300, cls: 'jolt' },
  SURPRISED:   { prio: 8, pose: 'seated',   face: 'surprised', dur: 1400, cls: 'jolt', next: 'EMBARRASSED' },
  EMBARRASSED: { prio: 8, pose: 'cheek',    face: 'blush',     dur: 2600 },
  INTRO:       { prio: 9, pose: 'stand',    face: 'neutral',   loop: true },
  VICTORY:     { prio: 10, pose: 'cheek',   face: 'content',   terminal: true, cls: 'hop-loop' },
  GRACIOUS:    { prio: 10, pose: 'seated',  face: 'content',   terminal: true, cls: 'breathe' },
  DEFEAT_SHOCK:{ prio: 10, pose: 'seated',  face: 'shocked',   dur: 2200, next: 'DEFEAT_TURN', cls: 'jolt', terminalSeq: true },
  DEFEAT_TURN: { prio: 10, pose: 'back',    face: 'teary',     dur: 1800, next: 'DEFEAT', terminalSeq: true },
  DEFEAT:      { prio: 10, pose: 'sulk',    face: 'teary',     terminal: true, cls: 'breathe-slow' },
  DRAW:        { prio: 10, pose: 'seated',  face: 'sigh',      terminal: true, cls: 'breathe' },
  // stage-3+ reactions to losing: flustered admiration / proud affection instead of sulking
  DEFEAT_SHY:  { prio: 10, pose: 'seated',  face: 'surprised', dur: 1500, next: 'FLUSTERED', cls: 'jolt', terminalSeq: true },
  FLUSTERED:   { prio: 10, pose: 'cheek',   face: 'blush',     terminal: true, cls: 'breathe' },
  PROUD_SURPRISE: { prio: 10, pose: 'seated', face: 'surprised', dur: 1200, next: 'PROUD', cls: 'jolt', terminalSeq: true },
  PROUD:       { prio: 10, pose: 'cheek',   face: 'content',   terminal: true, cls: 'hop-loop' },
  POKE:        { prio: 3, pose: 'seated',   face: 'puzzled',   dur: 1700, cls: 'jolt' },
};

export class AnimationManager {
  constructor(view, baseProvider) {
    this.view = view;               // { apply(stateName, def) }
    this.baseProvider = baseProvider; // () => base state name
    this.current = null;
    this.timer = null;
  }

  get name() { return this.current?.name; }
  get locked() { const d = this.current && STATES[this.current.name]; return !!(d && (d.terminal || d.terminalSeq)); }

  /** Request a state. Returns true if it was applied. */
  request(name, { force = false } = {}) {
    const def = STATES[name];
    if (!def) return false;
    const cur = this.current && STATES[this.current.name];
    if (!force && cur) {
      if (cur.terminal || cur.terminalSeq) return false;
      const active = !cur.loop && performance.now() < this.current.until;
      if (active && def.prio < cur.prio) return false;
    }
    this._set(name);
    return true;
  }

  _set(name) {
    clearTimeout(this.timer);
    const def = STATES[name];
    this.current = { name, until: def.dur ? performance.now() + def.dur : Infinity };
    this.view.apply(name, def);
    if (def.dur) this.timer = setTimeout(() => this._expire(name), def.dur);
  }

  _expire(name) {
    if (this.current?.name !== name) return;
    const def = STATES[name];
    if (def.next) this._set(def.next); else this._set(this.baseProvider());
  }

  /** Called when context changes (thinking started/stopped, selection...). */
  refreshBase() {
    const cur = this.current && STATES[this.current.name];
    if (!cur || cur.loop) {
      const base = this.baseProvider();
      if (base !== this.current?.name) this._set(base);
    }
  }

  reset(name = 'IDLE') { clearTimeout(this.timer); this.current = null; this._set(name); }
}
