// Relationship milestone scenes (visual-novel style). Shown only between matches.
// Each event: title card → scripted lines with expressions / effects → a player choice →
// closing card with the new relationship status.

const SCENE_W = 1280, SCENE_H = 800;
const wait = (ms) => new Promise(r => setTimeout(r, ms));

export class EventPlayer {
  constructor(root, { audio, strings, fill, settings }) {
    Object.assign(this, { root, audio, strings, fill, settings });
    this.playing = false;
    window.addEventListener('resize', () => this._fit());
  }

  get isPlaying() { return this.playing; }

  _fit() {
    const c = this.root.querySelector('.event-canvas'); if (!c) return;
    const vp = document.getElementById('viewport');
    let s = Math.min((vp?.clientWidth || window.innerWidth) / SCENE_W, (vp?.clientHeight || window.innerHeight) / SCENE_H);
    const fl = Math.floor(s); if (fl >= 1 && s - fl < 0.15) s = fl;
    c.style.transform = `translate(-50%, -50%) scale(${s})`;
  }

  /** Play the event for `stage`. Resolves when the player closes the final card. */
  async play(stage, { replay = false } = {}) {
    const ev = this.strings.events[stage]; if (!ev) return;
    this.playing = true;
    const info = this.strings.stages[stage];
    const prevSong = this.audio.songName || 'waltz';
    this.audio.setSong(ev.music || 'tender');
    const wrap = document.createElement('div');
    wrap.className = 'event-wrap scene-' + ev.scene;
    wrap.innerHTML = `
      <div class="event-canvas">
        <div class="event-bg" style="background-image:url('assets/backgrounds/scene-${ev.scene}.png')"></div>
        <div class="event-actor ${ev.bride ? 'bride' : ''}">
          ${ev.bride ? '<img class="px veil" src="assets/character/hero-veil.png" alt="">' : ''}
          <img class="px hero" src="assets/character/hero.png" alt="Bishop">
          ${ev.bride ? '<img class="px crown" src="assets/character/hero-crown.png" alt="">' : ''}
        </div>
        <div class="event-fx"></div>
        <div class="event-card"><div class="event-card-inner frame-paper">
          <div class="event-kicker">Relationship · Stage ${stage}</div>
          <div class="event-title">${esc(ev.title)}</div>
          <div class="event-sub">${esc(info.name)}</div>
        </div></div>
        <div class="event-box frame-paper" hidden>
          <div class="portrait event-portrait"><img class="px" alt=""></div>
          <div class="event-body">
            <div class="nameplate">${esc(this.strings.name)}</div>
            <p class="event-text"></p>
            <div class="event-choices"></div>
          </div>
          <span class="event-next">▼</span>
        </div>
        ${replay ? '<button class="btn btn-dark event-skip">Close</button>' : ''}
      </div>`;
    this.root.appendChild(wrap);
    this.wrap = wrap;
    this._fit();
    const box = wrap.querySelector('.event-box'), text = wrap.querySelector('.event-text'), face = wrap.querySelector('.event-portrait img');
    const choicesEl = wrap.querySelector('.event-choices'), card = wrap.querySelector('.event-card');
    let skipped = false;
    wrap.querySelector('.event-skip')?.addEventListener('click', (e) => { e.stopPropagation(); skipped = true; this._advance?.(); });

    this.audio.play('stageup');
    await this._waitClick(wrap, 2600);
    card.classList.add('out');
    await wait(350);
    card.hidden = true;
    box.hidden = false;

    const run = async (steps) => {
      for (const step of steps) {
        if (skipped) return;
        if (step.choice) {
          const pick = await this._choice(choicesEl, step.choice);
          if (skipped) return;
          await run(pick.reply);
          continue;
        }
        face.src = `assets/character/face-${step.f}.png`;
        face.parentElement.classList.remove('face-pop'); void face.offsetWidth; face.parentElement.classList.add('face-pop');
        if (step.fx) this._fx(step.fx);
        await this._type(text, this.fill(step.t), wrap);
        if (skipped) return;
        await this._waitClick(wrap);
      }
    };
    await run(ev.script);

    // closing card
    if (!skipped) {
      box.hidden = true;
      card.hidden = false; card.classList.remove('out');
      card.querySelector('.event-kicker').textContent = replay ? 'Memory' : 'Relationship deepened';
      card.querySelector('.event-title').textContent = info.name;
      card.querySelector('.event-sub').textContent = '"' + this.fill(info.quote) + '"';
      card.classList.add('final');
      this._fx(stage === 5 ? 'petals' : 'hearts');
      await this._waitClick(wrap, 900);
    }
    wrap.classList.add('leaving');
    await wait(400);
    wrap.remove();
    this.audio.setSong(prevSong);
    this.playing = false;
  }

  _type(el, str, wrap) {
    return new Promise(res => {
      const speed = Math.max(0, this.settings.get('textSpeed') ?? 26);
      let i = 0, done = false;
      const finish = () => { if (done) return; done = true; clearInterval(t); el.textContent = str; wrap.removeEventListener('pointerdown', skip); window.removeEventListener('keydown', key); res(); };
      const skip = (e) => { if (e.target.closest('.event-choices, .event-skip')) return; finish(); };
      const key = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); finish(); } };
      if (!speed) { el.textContent = str; done = true; res(); return; }
      el.textContent = '';
      const t = setInterval(() => { i++; el.textContent = str.slice(0, i); if (i >= str.length) finish(); }, speed);
      setTimeout(() => { wrap.addEventListener('pointerdown', skip); window.addEventListener('keydown', key); }, 120);
    });
  }

  _waitClick(wrap, minMs = 250) {
    return new Promise(res => {
      const t0 = performance.now();
      const done = () => { wrap.removeEventListener('pointerdown', on); window.removeEventListener('keydown', key); this._advance = null; res(); };
      const on = (e) => { if (e.target.closest('.event-choices')) return; if (performance.now() - t0 >= minMs) done(); };
      const key = (e) => { if ((e.key === ' ' || e.key === 'Enter') && performance.now() - t0 >= minMs) { e.preventDefault(); done(); } };
      this._advance = done;
      setTimeout(() => { wrap.addEventListener('pointerdown', on); window.addEventListener('keydown', key); }, 80);
    });
  }

  _choice(el, options) {
    return new Promise(res => {
      el.innerHTML = '';
      this.wrap.classList.add('choosing');
      options.forEach((o) => {
        const b = document.createElement('button');
        b.className = 'event-choice'; b.textContent = this.fill(o.t);
        b.addEventListener('click', (e) => { e.stopPropagation(); this.audio.play('heart'); el.innerHTML = ''; this.wrap.classList.remove('choosing'); res(o); });
        el.appendChild(b);
      });
      this._advance = () => { el.innerHTML = ''; this.wrap.classList.remove('choosing'); res(options[0]); };
      setTimeout(() => el.querySelector('button')?.focus(), 50);
    });
  }

  _fx(kind) {
    const layer = this.wrap?.querySelector('.event-fx'); if (!layer) return;
    if (document.documentElement.classList.contains('reduced-motion')) return;
    const add = (cls, n, life, setup) => {
      for (let i = 0; i < n; i++) setTimeout(() => {
        const e = document.createElement(cls === 'heart' ? 'img' : 'i');
        e.className = 'fx-' + cls;
        if (cls === 'heart') { e.src = 'assets/ui/heart.png'; e.className += ' px'; }
        setup(e, i); layer.appendChild(e); setTimeout(() => e.remove(), life);
      }, i * 90);
    };
    if (kind === 'hearts') { this.audio.play('heart'); add('heart', 14, 3200, (e) => { e.style.left = (35 + Math.random() * 30) + '%'; e.style.setProperty('--d', (Math.random() * 120 - 60) + 'px'); }); }
    if (kind === 'sparkle') add('spark', 18, 1600, (e) => { e.style.left = (20 + Math.random() * 60) + '%'; e.style.top = (15 + Math.random() * 50) + '%'; });
    if (kind === 'petals') add('petal', 40, 6000, (e) => { e.style.left = Math.random() * 100 + '%'; e.style.animationDelay = (Math.random() * 1.5) + 's'; e.style.setProperty('--d', (Math.random() * 160 - 40) + 'px'); e.style.background = Math.random() < 0.5 ? '#f6a9c9' : '#ffffff'; });
    if (kind === 'ring') { this.audio.play('stageup'); const r = document.createElement('div'); r.className = 'fx-ring'; layer.appendChild(r); setTimeout(() => r.remove(), 3000); this._fx('sparkle'); }
  }
}

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
