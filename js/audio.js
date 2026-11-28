// All sound is synthesised at runtime with WebAudio (original, no external files):
// wooden piece "tok"s, capture, check chime, mate fanfare, UI blips and a looping
// music-box waltz. The game is fully playable with audio off or unsupported.

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Audio {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.musicTimer = null;
    this.musicPos = 0;
  }

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain(); this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain(); this.musicBus.connect(this.master);
      // soft room reverb for the music box
      this.verb = this.ctx.createConvolver(); this.verb.buffer = this._impulse(1.6);
      const vg = this.ctx.createGain(); vg.gain.value = 0.35; this.verb.connect(vg); vg.connect(this.musicBus);
      this.applyVolumes();
      if (this.settings.get('music')) this.startMusic();
    } catch (e) { console.warn('Audio unavailable', e); this.ctx = null; }
  }

  _impulse(sec) {
    const rate = this.ctx.sampleRate, len = rate * sec, buf = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    return buf;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.settings;
    this.sfxBus.gain.value = s.get('sfx') ? s.get('sfxVolume') : 0;
    this.musicBus.gain.value = s.get('music') ? s.get('musicVolume') * 0.5 : 0;
    if (s.get('music') && !this.musicTimer) this.startMusic();
    if (!s.get('music') && this.musicTimer) this.stopMusic();
  }

  _noise(dur) {
    const len = Math.floor(this.ctx.sampleRate * dur), b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = b; return src;
  }

  _tone(freq, t, dur, { type = 'sine', gain = 0.3, bus = this.sfxBus, attack = 0.004, glide = null } = {}) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
    return g;
  }

  _tok(t, pitch = 1, gain = 0.5) {
    const n = this._noise(0.06), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 1100 * pitch; f.Q.value = 3;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    n.connect(f); f.connect(g); g.connect(this.sfxBus); n.start(t);
    this._tone(180 * pitch, t, 0.09, { type: 'triangle', gain: gain * 0.5, glide: 120 * pitch });
  }

  play(name) {
    if (!this.ctx || !this.settings.get('sfx')) return;
    const t = this.ctx.currentTime + 0.005;
    switch (name) {
      case 'move': this._tok(t, 1 + (Math.random() - 0.5) * 0.08); break;
      case 'capture': this._tok(t, 1.1, 0.6); this._tok(t + 0.05, 0.8, 0.45); this._tone(1320, t + 0.02, 0.12, { type: 'square', gain: 0.04 }); break;
      case 'castle': this._tok(t, 1); this._tok(t + 0.11, 0.92); break;
      case 'check': [76, 83].forEach((n, i) => this._tone(NOTE(n), t + i * 0.09, 0.5, { type: 'triangle', gain: 0.14 })); break;
      case 'promote': [72, 76, 79, 84].forEach((n, i) => this._tone(NOTE(n), t + i * 0.07, 0.3, { type: 'square', gain: 0.05 })); break;
      case 'select': this._tone(NOTE(84), t, 0.05, { type: 'square', gain: 0.035 }); break;
      case 'click': this._tone(NOTE(79), t, 0.06, { type: 'square', gain: 0.05 }); this._tone(NOTE(86), t + 0.03, 0.05, { type: 'square', gain: 0.03 }); break;
      case 'illegal': this._tone(150, t, 0.12, { type: 'square', gain: 0.06, glide: 110 }); break;
      case 'notify': this._tone(NOTE(81), t, 0.18, { type: 'sine', gain: 0.12 }); break;
      case 'win': [72, 76, 79, 84, 88].forEach((n, i) => this._tone(NOTE(n), t + i * 0.12, 0.6, { type: 'triangle', gain: 0.13 })); break;
      case 'lose': [76, 72, 69, 64].forEach((n, i) => this._tone(NOTE(n), t + i * 0.2, 0.7, { type: 'triangle', gain: 0.13 })); break;
      case 'draw': [72, 71, 72].forEach((n, i) => this._tone(NOTE(n), t + i * 0.18, 0.5, { type: 'triangle', gain: 0.11 })); break;
      case 'stageup': [72, 76, 79, 84, 88, 91].forEach((n, i) => this._tone(NOTE(n), t + i * 0.09, 0.9, { type: 'sine', gain: 0.1 })); break;
      case 'heart': this._tone(NOTE(88), t, 0.12, { type: 'sine', gain: 0.07 }); this._tone(NOTE(93), t + 0.08, 0.2, { type: 'sine', gain: 0.06 }); break;
      case 'mate': this._tone(NOTE(57), t, 1.4, { type: 'triangle', gain: 0.18 }); [69, 72, 76, 81].forEach((n, i) => this._tone(NOTE(n), t + 0.08 * i, 1.2, { type: 'sine', gain: 0.1 })); break;
    }
  }

  // ---------- music (original compositions, synthesised as a music box) ----------
  /** Switch the looping song: 'waltz' (her theme), 'waltzWarm' (her theme in major — later
   *  relationship stages), 'tender' (confession scenes) or 'wedding'. */
  setSong(name) {
    if (this.songName === name) return;
    this.songName = name;
    if (this.musicTimer) { this.stopMusic(); this.startMusic(); }
  }

  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const song = SONGS[this.songName || 'waltz'] || SONGS.waltz;
    const beat = 60 / song.bpm;
    let bar = 0; let next = this.ctx.currentTime + 0.3;
    const box = (n, t, d, g) => {
      const out = this._tone(NOTE(n), t, d, { type: 'sine', gain: g, bus: this.musicBus, attack: 0.002 });
      out.connect(this.verb);
      this._tone(NOTE(n) * 4.01, t, d * 0.3, { type: 'sine', gain: g * 0.12, bus: this.musicBus, attack: 0.001 });
    };
    const schedule = () => {
      if (!this.ctx) return;
      while (next < this.ctx.currentTime + 1.2) {
        const b = bar % song.melody.length;
        let t = next;
        for (const [n, len] of song.melody[b]) { if (n) box(n, t, Math.max(0.6, len * beat * 1.4), 0.11); t += len * beat; }
        const [root, ...up] = song.chords[b];
        box(root, next, beat * 2.4, 0.08);
        up.forEach(n => { box(n, next + beat, beat * 0.9, 0.035); box(n, next + beat * 2, beat * 0.9, 0.03); });
        if (song.bells && b % 2 === 0) { const out = this._tone(NOTE(up[up.length - 1] + 24), next, 2.6, { type: 'sine', gain: 0.05, bus: this.musicBus }); out.connect(this.verb); }
        next += 3 * beat; bar++;
      }
    };
    schedule();
    this.musicTimer = setInterval(schedule, 300);
  }

  stopMusic() { clearInterval(this.musicTimer); this.musicTimer = null; }
}

// melody per bar: [midi, beats] (0 = rest); chords: [bass, ...upper voices]; all 3/4
const WALTZ = {
  bpm: 84,
  melody: [
    [[76, 1], [72, 1], [69, 1]], [[71, 2], [72, 1]], [[74, 1], [71, 1], [67, 1]], [[69, 3]],
    [[72, 1], [76, 1], [81, 1]], [[79, 1.5], [77, 0.5], [76, 1]], [[74, 1], [72, 1], [71, 1]], [[76, 3]],
    [[77, 1], [76, 1], [74, 1]], [[72, 2], [69, 1]], [[71, 1], [72, 1], [74, 1]], [[76, 2], [0, 1]],
    [[81, 1], [79, 1], [76, 1]], [[77, 1], [74, 1], [71, 1]], [[72, 1], [71, 1], [68, 1]], [[69, 3]],
  ],
  chords: [
    [45, 57, 60, 64], [44, 56, 59, 64], [43, 55, 59, 62], [45, 57, 60, 64],
    [41, 57, 60, 65], [36, 55, 60, 64], [38, 57, 62, 65], [40, 56, 59, 64],
    [38, 57, 62, 65], [45, 57, 60, 64], [43, 55, 59, 62], [40, 56, 59, 64],
    [41, 57, 60, 65], [38, 57, 62, 65], [40, 56, 59, 64], [45, 57, 60, 64],
  ],
};
// Her theme "warms up": the same tune moved from A minor to A major (C, F, G raised).
const toMajor = (n) => ([0, 5, 7].includes(((n % 12) + 12) % 12) ? n + 1 : n);
const WALTZ_WARM = { bpm: 80, melody: WALTZ.melody.map(bar => bar.map(([n, l]) => [n ? toMajor(n) : 0, l])), chords: WALTZ.chords.map(c => c.map(toMajor)) };
const TENDER = {
  bpm: 66,
  melody: [[[69, 2], [72, 1]], [[77, 2], [76, 1]], [[74, 1], [72, 1], [70, 1]], [[72, 3]],
           [[69, 2], [72, 1]], [[79, 2], [77, 1]], [[76, 1], [74, 1], [76, 1]], [[77, 3]]],
  chords: [[41, 57, 60, 65], [45, 57, 60, 64], [46, 58, 62, 65], [48, 55, 60, 64],
           [41, 57, 60, 65], [38, 57, 62, 65], [48, 55, 60, 64], [41, 57, 60, 65]],
};
const WEDDING = {
  bpm: 76, bells: true,
  melody: [[[72, 1], [76, 1], [79, 1]], [[84, 2], [83, 1]], [[81, 1], [79, 1], [77, 1]], [[76, 3]],
           [[77, 1], [81, 1], [84, 1]], [[83, 1.5], [81, 0.5], [79, 1]], [[77, 1], [76, 1], [74, 1]], [[72, 3]]],
  chords: [[36, 55, 60, 64], [43, 55, 59, 62], [41, 57, 60, 65], [36, 55, 60, 64],
           [41, 57, 60, 65], [43, 55, 59, 62], [43, 53, 59, 62], [36, 55, 60, 64]],
};
const SONGS = { waltz: WALTZ, waltzWarm: WALTZ_WARM, tender: TENDER, wedding: WEDDING };
