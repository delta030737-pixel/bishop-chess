// Character view (sprites on the stage + dialogue portrait) and the director that turns
// real game events into reactions. Expressions, poses, idle behaviour and dialogue all
// depend on the current relationship stage with Bishop.
import { AnimationManager, STATES } from './animation-manager.js';
import { Dialogue, PIECE_NAMES } from './character-dialogue.js';

const POSES = ['seated', 'moving', 'back', 'thinking', 'cheek', 'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'stand', 'sulk', 'sleep'];
const FACES = ['neutral', 'attentive', 'surprised', 'sleepy', 'content', 'puzzled', 'alert', 'blush', 'annoyed', 'teary', 'sigh', 'shocked', 'bride', 'bride-content', 'bride-teary'];
const EMOTES = { bubble: 'bubble', heart: 'heart', question: 'question', anger: 'anger', zzz: 'zzz', swirl: 'swirl' };

// How each stage colours the base animation states (only the differences are listed).
export const STAGE_STYLE = {
  1: { // cold, formal, rarely smiles
    VICTORY: { pose: 'seated', face: 'content', cls: 'breathe' }, SMUG: { pose: 'seated' }, SMIRK: { pose: 'seated' },
    EMBARRASSED: { pose: 'seated' }, POKE: { face: 'annoyed' },
  },
  2: { // relaxed, small smiles, playful
    IDLE: { face: 'attentive' }, POKE: { face: 'puzzled' },
  },
  3: { // blushing, shy, flustered
    WATCHING: { face: 'attentive' }, IMPATIENT: { face: 'blush', emote: null }, VICTORY: { face: 'blush' },
    SMIRK: { face: 'blush' }, POKE: { face: 'blush', cls: 'jolt' }, CONFIDENT: { face: 'content' },
  },
  4: { // warm, affectionate, still competitive
    IDLE: { face: 'attentive' }, WATCHING: { face: 'content' }, IMPATIENT: { face: 'content', emote: null },
    UNIMPRESSED: { face: 'puzzled' }, ANNOYED: { face: 'puzzled', emote: null, cls: 'tilt' },
    POKE: { pose: 'cheek', face: 'content', cls: 'hop' },
  },
  5: { // loving, peaceful, comfortable
    IDLE: { face: 'attentive', cls: 'breathe-slow' }, WATCHING: { face: 'attentive' }, IMPATIENT: { face: 'content', emote: null },
    UNIMPRESSED: { face: 'content' }, ANNOYED: { face: 'puzzled', emote: null, cls: 'tilt' },
    POKE: { pose: 'cheek', face: 'content', cls: 'hop' }, THINKING: { cls: 'breathe-slow think' },
  },
};

// Idle mannerisms per stage: [weight, action]
const IDLE_ACTS = {
  1: [[0.25, 'sigh'], [0.75, null]],
  2: [[0.3, 'smile'], [0.7, null]],
  3: [[0.45, 'blush'], [0.2, 'smile'], [0.35, null]],
  4: [[0.4, 'smile'], [0.25, 'heart'], [0.15, 'cheek'], [0.1, 'blush'], [0.1, null]],
  5: [[0.4, 'smile'], [0.3, 'heart'], [0.2, 'cheek'], [0.1, null]],
};

export function preloadCharacterAssets() {
  const urls = [
    ...POSES.map(p => `assets/character/pose-${p}.png`),
    ...FACES.map(f => `assets/character/face-${f}.png`),
    ...Object.values(EMOTES).map(e => `assets/ui/${e}.png`),
  ];
  return Promise.all(urls.map(u => new Promise(res => { const i = new Image(); i.onload = i.onerror = res; i.src = u; })));
}

class CharacterView {
  constructor({ actor, pose, emote, face, portrait, statusEl, stageInner }, styler) {
    Object.assign(this, { actor, pose, emote, face, portrait, statusEl, stageInner });
    this.styler = styler;
    this.faceName = 'neutral';
    this.def = null;
    this._blinkLoop();
    this._fidgetLoop();
  }

  apply(name, baseDef) {
    const def = { ...baseDef, ...(this.styler?.(name) || {}) };
    this.def = def;
    this.stateName = name;
    this.setPose(def.pose);
    this.setFace(def.face);
    this.setEmote(def.emote || null);
    this.actor.className = 'actor ' + (def.cls || '') + (def.pose === 'sleep' ? ' sleeping' : '');
    this.actor.dataset.state = name;
    this.actor.dataset.face = def.face;
    if (this.statusEl) this.statusEl.textContent = STATUS_TEXT[name] || '';
    this._thinkLook(name === 'THINKING');
  }

  setPose(p) { const src = `assets/character/pose-${p}.png`; if (!this.pose.src.endsWith(src)) this.pose.src = src; this.poseName = p; }
  setFace(f) {
    this.faceName = f;
    const src = `assets/character/face-${f}.png`;
    if (!this.face.src.endsWith(src)) {
      this.face.src = src;
      this.portrait.classList.remove('face-pop'); void this.portrait.offsetWidth; this.portrait.classList.add('face-pop');
    }
  }
  setEmote(e) {
    if (!e) { this.emote.hidden = true; this.emote.removeAttribute('src'); return; }
    this.emote.src = `assets/ui/${EMOTES[e]}.png`;
    this.emote.dataset.kind = e;
    this.emote.hidden = false;
    this.emote.classList.remove('emote-pop'); void this.emote.offsetWidth; this.emote.classList.add('emote-pop');
  }

  /** Little pixel hearts drifting up from her (stage 3+ affection). */
  floatHearts(n = 3) {
    if (!this.stageInner || document.documentElement.classList.contains('reduced-motion')) return;
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        const h = document.createElement('img');
        h.className = 'float-heart px'; h.src = 'assets/ui/heart.png'; h.alt = '';
        h.style.setProperty('--hx', (52 + Math.round((Math.random() - 0.5) * 30)) + '%');
        h.style.setProperty('--hd', (Math.random() < 0.5 ? -1 : 1) * (4 + Math.round(Math.random() * 8)));
        this.stageInner.appendChild(h);
        setTimeout(() => h.remove(), 2600);
      }, i * 260);
    }
  }

  _blinkLoop() {
    const tick = () => {
      const blinkable = ['neutral', 'attentive', 'puzzled', 'alert'];
      if (this.def && blinkable.includes(this.faceName) && this.def.pose !== 'sleep') {
        const keep = this.faceName;
        this.face.src = 'assets/character/face-content.png';
        setTimeout(() => { if (this.faceName === keep) this.face.src = `assets/character/face-${keep}.png`; }, 130);
      }
      setTimeout(tick, 2400 + Math.random() * 3600);
    };
    setTimeout(tick, 2000);
  }

  _fidgetLoop() {
    const tick = () => {
      if (this.stateName === 'IDLE' || this.stateName === 'ATTENTIVE') {
        const dx = [-1, 1][Math.floor(Math.random() * 2)];
        this.actor.style.setProperty('--fx', dx);
        setTimeout(() => this.actor.style.setProperty('--fx', 0), 1100 + Math.random() * 900);
      }
      setTimeout(tick, 5000 + Math.random() * 6000);
    };
    setTimeout(tick, 4000);
  }

  _thinkLook(on) {
    clearInterval(this._thinkTimer);
    if (!on) return;
    let down = false;
    this._thinkTimer = setInterval(() => {
      if (this.stateName !== 'THINKING') return clearInterval(this._thinkTimer);
      down = !down;
      this.setFace(down ? 'content' : (Math.random() < 0.3 ? 'puzzled' : 'neutral'));
    }, 1900);
  }
}

const STATUS_TEXT = {
  IDLE: 'Waiting for your move', ATTENTIVE: 'Watching closely', WATCHING: 'Watching your move', THINKING: 'Thinking…',
  MOVING: 'Moving a piece', CONFIDENT: 'Pleased', SMUG: 'Smug', SURPRISED: 'Surprised!', EMBARRASSED: 'Flustered',
  PUZZLED: 'Puzzled', UNIMPRESSED: 'Unimpressed', SMIRK: 'Smirking', ANNOYED: 'Annoyed', CHECKED: 'In check!',
  IMPRESSED: 'Impressed', SLEEPING: 'Dozing off…', WAKING: 'Startled awake', IMPATIENT: 'Impatient', NOD: 'Ready',
  VICTORY: 'Victorious', GRACIOUS: 'Gracious', DEFEAT_SHOCK: 'Shocked', DEFEAT_TURN: 'Sulking', DEFEAT: 'Sulking', DRAW: 'Unsatisfied', INTRO: 'Arriving',
  DEFEAT_SHY: 'Stunned', FLUSTERED: 'Flustered', PROUD_SURPRISE: 'Surprised', PROUD: 'Proud of you', POKE: 'Noticed you',
};

export class CharacterDirector {
  constructor(els, game, settings, audio, relationship) {
    this.game = game; this.settings = settings; this.audio = audio; this.rel = relationship;
    this.view = new CharacterView(els, (name) => this.styleFor(name));
    this.dialogue = new Dialogue(els.text, els.dialogueBox, settings, relationship);
    this.selecting = false;
    this.inIntro = false;
    this.undoCount = 0;
    this.anim = new AnimationManager(this.view, () => this.baseState());
    this.anim.reset('IDLE');
    this._wire();
    this._idleLoop();
    els.actor.addEventListener('click', () => this.poke());
  }

  get stage() { return this.rel ? this.rel.stage : 1; }
  styleFor(name) { return STAGE_STYLE[this.stage]?.[name] || null; }

  baseState() {
    const g = this.game;
    if (g.status === 'playing' && g.aiThinking) return 'THINKING';
    if (this.sleeping) return 'SLEEPING';
    if (this.selecting) return 'ATTENTIVE';
    return 'IDLE';
  }

  /** Re-apply the current state so a stage change shows immediately. */
  refreshStyle() { const n = this.anim.name; if (n) this.view.apply(n, STATES[n]); }

  _wire() {
    const g = this.game;
    g.on('reset', () => { this.sleeping = false; this.selecting = false; this.undoCount = 0; this._clearIdle(); this.anim.reset('IDLE'); });
    g.on('aiQueued', () => { this._clearIdle(); });
    g.on('thinkStart', () => {
      this.anim.refreshBase();
      if (g.chess.history().length > 6) this.dialogue.say('thinking', { priority: 0, chance: 0.18, cooldown: 25000 });
    });
    g.on('thinkEnd', () => this.anim.refreshBase());
    g.on('move', (info) => this._onMove(info));
    g.on('classify', (c) => this._onClassify(c));
    g.on('gameOver', (r) => this._onGameOver(r));
    g.on('undo', () => {
      this.undoCount++;
      if (this.anim.request('PUZZLED')) this.dialogue.say(this.undoCount >= 3 ? 'undoMany' : 'undo', { priority: 1 });
      this._startIdleTimers();
    });
    g.on('engineFallback', () => this.dialogue.say('fallback', { priority: 2 }));
  }

  // ----- player interaction hooks -----
  onSelect() { this._activity(); this.selecting = true; this.anim.refreshBase(); }
  onDeselect() { this.selecting = false; this.anim.refreshBase(); }
  onInvalid(reason) {
    this._activity();
    if (reason === 'not-your-turn' && this.game.aiThinking) this.dialogue.say('thinking', { priority: 0, chance: 0.5, cooldown: 8000 });
  }

  /** Clicking Bishop: a stage-specific reaction. Purely conversational (no affection). */
  poke() {
    if (this.inIntro || this.anim.locked) { if (this.anim.locked && this.stage >= 3) this.view.floatHearts(2); return; }
    const now = performance.now();
    if (now - (this._lastPoke || 0) < 4000) return;
    this._lastPoke = now;
    if (this.sleeping) { this._activity(); return; }
    if (this.anim.request('POKE')) {
      this.dialogue.say('poke', { priority: 1 });
      if (this.stage >= 4) this.view.floatHearts(3);
      this.audio?.play('notify');
    }
  }

  _activity() {
    if (this.sleeping) {
      this.sleeping = false;
      this.anim.request('WAKING', { force: !this.anim.locked });
      this.dialogue.say('wake', { priority: 2 });
    }
    if (this.game.isPlayerTurn) this._startIdleTimers();
  }

  _idleLoop() {
    const tick = () => {
      const n = this.anim.name;
      if ((n === 'IDLE' || n === 'ATTENTIVE') && !this.inIntro) {
        const acts = IDLE_ACTS[this.stage];
        let r = Math.random(), act = null;
        for (const [w, a] of acts) { if ((r -= w) <= 0) { act = a; break; } }
        const v = this.view, keepFace = v.faceName, keepPose = v.poseName, state = n;
        const restore = (ms) => setTimeout(() => { if (this.anim.name === state) { v.setFace(keepFace); v.setPose(keepPose); } }, ms);
        if (act === 'sigh') { v.setFace('sigh'); restore(1500); }
        if (act === 'smile') { v.setFace('content'); restore(2200); }
        if (act === 'blush') { v.setFace('blush'); v.actor.style.setProperty('--fx', -1); setTimeout(() => v.actor.style.setProperty('--fx', 0), 1600); restore(1800); }
        if (act === 'heart') { v.setFace('content'); v.floatHearts(2); restore(2000); }
        if (act === 'cheek') { v.setPose('cheek'); v.setFace('content'); restore(4000); }
      }
      setTimeout(tick, 7000 + Math.random() * 6000);
    };
    setTimeout(tick, 6000);
  }

  _onMove(info) {
    const piece = (t) => PIECE_NAMES[t];
    const react = (state, key, opts) => {
      // a reaction line is only spoken if its animation actually plays
      const force = this.anim.name === 'MOVING' && !this.anim.locked;
      if (this.anim.request(state, { force }) && key) this.dialogue.say(key, opts);
    };
    this.selecting = false;
    if (info.by === 'player') {
      this._clearIdle();
      if (info.mate) return; // handled by gameOver
      if (info.check) react('CHECKED', 'aiChecked', { priority: 1 });
      else if (info.capturedValue >= 500) react('ANNOYED', 'playerCaptureBig', { vars: { piece: piece(info.captured) } });
      else if (info.promotion) react('IMPRESSED', 'playerPromote', { vars: { piece: piece(info.promotion) } });
      else react('WATCHING');
    } else {
      this.anim.request('MOVING', { force: !this.anim.locked });
      setTimeout(() => {
        if (this.game.status !== 'playing' || this.anim.name !== 'MOVING') return;
        if (info.check) react('SMUG', 'aiCheck', { priority: 1 });
        else if (info.promotion) react('CONFIDENT', 'aiPromote', { vars: { piece: piece(info.promotion) } });
        else if (info.captured) {
          if (info.capturedValue >= 300) react('CONFIDENT', 'aiCaptureBig', { vars: { piece: piece(info.captured) } });
          else react('CONFIDENT', 'aiCapture', { priority: 0, chance: 0.45 });
        } else if (info.castle) this.dialogue.say('aiCastle', { priority: 0, chance: 0.5 });
      }, 420);
      this._startIdleTimers();
    }
  }

  _onClassify({ quality }) {
    if (this.game.status !== 'playing') return;
    switch (quality) {
      case 'brilliant': if (this.anim.request('SURPRISED')) { this.dialogue.say('brilliant', { priority: 2 }); if (this.stage >= 3) setTimeout(() => this.view.floatHearts(this.stage), 1400); } break;
      case 'great': if (this.anim.request('IMPRESSED')) this.dialogue.say('great', { priority: 1 }); break;
      case 'blunder': if (this.anim.request('UNIMPRESSED')) this.dialogue.say('blunder', { priority: 1 }); break;
      case 'mistake': if (this.anim.request('PUZZLED')) this.dialogue.say('mistake', { priority: 1 }); break;
      case 'inaccuracy': if (Math.random() < 0.4 && this.anim.request('PUZZLED')) this.dialogue.say('inaccuracy', { priority: 0 }); break;
    }
  }

  _onGameOver(r) {
    this._clearIdle();
    this.selecting = false; this.sleeping = false;
    const s = this.stage;
    setTimeout(() => {
      if (r.reason === 'resignation') { this.anim.request(s >= 4 ? 'PROUD' : 'GRACIOUS', { force: true }); this.dialogue.say('resigned', { priority: 2 }); }
      else if (r.aiWon) { this.anim.request('VICTORY', { force: true }); this.dialogue.say('aiWins', { priority: 2 }); }
      else if (r.playerWon) {
        this.anim.request(s <= 2 ? 'DEFEAT_SHOCK' : s === 3 ? 'DEFEAT_SHY' : 'PROUD_SURPRISE', { force: true });
        this.dialogue.say('playerWins', { priority: 2 });
        if (s >= 3) setTimeout(() => this.view.floatHearts(s), 1500);
      } else {
        this.anim.request('DRAW', { force: true });
        this.dialogue.say(r.reason === 'stalemate' ? 'stalemate' : r.reason === 'threefold repetition' ? 'repetition' : 'draw', { priority: 2 });
      }
    }, 500);
  }

  /** A stage-aware line after the result has been shown (e.g. when the result card closes). */
  afterMatch() {
    const st = this.rel?.stats;
    if (st && st.lossStreak >= 3 && this.dialogue.has('lossStreak')) return this.dialogue.say('lossStreak', { priority: 2 });
    if (st && st.winStreak >= 2 && this.dialogue.has('winStreak')) return this.dialogue.say('winStreak', { priority: 2 });
    return this.dialogue.say('afterMatch', { priority: 2 });
  }

  _startIdleTimers() {
    this._clearIdle();
    const g = this.game;
    this._impTimer = setTimeout(() => {
      if (g.isPlayerTurn && !this.anim.locked) { if (this.anim.request('IMPATIENT')) this.dialogue.say('impatient', { priority: 1 }); }
    }, 45000);
    this._sleepTimer = setTimeout(() => {
      if (g.isPlayerTurn && !this.anim.locked) { this.sleeping = true; this.selecting = false; this.anim.request('SLEEPING', { force: true }); }
    }, 150000);
  }
  _clearIdle() { clearTimeout(this._impTimer); clearTimeout(this._sleepTimer); }

  /** Choose the opening conversation for this match from stage + history. */
  _openingLines({ rematch }) {
    const rel = this.rel, st = rel?.stats || {}, s = this.stage, d = this.dialogue;
    const out = [];
    const firstEver = rel && s === 1 && !st.games && !rematch;
    const away = rel && st.lastPlayed && rel.daysSince(st.lastPlayed) >= 1;
    if (firstEver) out.push(['firstMeeting']);
    else if (rematch) out.push(['rematch']);
    else if (away && d.has('welcomeBack')) out.push(['welcomeBack']);
    else out.push(['intro']);
    // one optional "context" line: anniversary, memories, results, small talk
    const wd = st.weddingDate ? rel.daysSince(st.weddingDate) : null;
    if (s === 5 && wd && wd > 0 && wd % 30 === 0 && !rematch) out.push(['anniversary', { days: wd }]);
    else if (s === 5 && Math.random() < 0.25) out.push(['reminisce', { games: st.games, wins: st.wins }]);
    else if (st.lastResult === 'win' && s >= 2 && Math.random() < 0.5) out.push(['startAfterWin']);
    else if (st.lastResult === 'loss' && s >= 2 && Math.random() < 0.4) out.push(['startAfterLoss']);
    else if (s >= 2 && Math.random() < 0.45) out.push(['chat']);
    const odds = this.game.odds;
    if (odds && odds !== 'none') out.push(['oddsStart', { piece: PIECE_NAMES[odds] }]);
    else if (!firstEver) out.push([this.game.playerColor === 'b' ? 'startBlack' : 'start']);
    return out;
  }

  /** Intro: she walks in, pauses, sits down and greets the player. */
  async intro({ rematch = false } = {}) {
    this.inIntro = true;
    const a = this.view.actor;
    const lines = this._openingLines({ rematch });
    this.anim.reset('INTRO');
    if (!rematch && !this.settings.get('reducedMotion')) {
      const frames = ['walk1', 'walk2', 'walk3', 'walk4'];
      const steps = 22; const startX = 120;
      for (let i = 0; i <= steps; i++) {
        this.view.setPose(frames[i % 4]);
        a.style.setProperty('--wx', Math.round(startX * (1 - i / steps)));
        await wait(110);
      }
      a.style.setProperty('--wx', 0);
      this.view.setPose('walk0'); await wait(250);
      this.view.setPose('stand'); this.view.setEmote('bubble');
      await wait(700);
      this.view.setEmote(null);
      a.classList.add('sit-down');
      await wait(260);
    }
    a.style.setProperty('--wx', 0);
    this.anim.reset('NOD');
    if (this.stage >= 4) this.view.floatHearts(2);
    for (let i = 0; i < lines.length; i++) {
      const [key, vars] = lines[i];
      this.dialogue.say(key, { priority: 2, vars });
      if (i < lines.length - 1) {
        const speed = this.settings.get('textSpeed') || 0;
        const txt = (this.dialogue.lastText || '').length || 40;
        await wait(Math.min(4200, 1300 + (speed ? 0 : 0) + txt * Math.max(speed, 18)));
      }
    }
    this.inIntro = false;
    if (this.game.playerColor === 'w') this._startIdleTimers();
  }
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));
