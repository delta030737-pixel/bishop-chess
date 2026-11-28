// UI: layout scaling, side panels, move history, captured trays, modals, toasts.
const $ = (s) => document.querySelector(s);
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const ORDER = ['q', 'r', 'b', 'n', 'p'];
const NAMES = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight', p: 'Pawn' };

// ---------- layout: fixed logical canvas scaled to the window ----------
const LAYOUTS = { wide: { w: 1480, h: 920 }, tall: { w: 720, h: 1500 }, compact: { w: 1264, h: 718 } };
/** Pick a composition for the visible area and scale the fixed logical canvas to fit it.
 *  wide = desktop/laptop/tablet landscape · tall = phone/tablet portrait ·
 *  compact = short landscape screens (phones on their side, small windows). */
export function chooseLayout(vw, vh) {
  if (vw / vh < 0.95) return 'tall';
  if (vh < 560) return 'compact';
  return 'wide';
}
export function viewportSize() {
  const vp = document.getElementById('viewport');
  return { vw: vp?.clientWidth || window.innerWidth, vh: vp?.clientHeight || window.innerHeight };
}
export function fitLayout() {
  const app = $('#app');
  const { vw, vh } = viewportSize();
  const mode = chooseLayout(vw, vh);
  for (const m of Object.keys(LAYOUTS)) app.classList.toggle('layout-' + m, m === mode);
  const { w, h } = LAYOUTS[mode];
  let s = Math.min(vw / w, vh / h);
  // snap to a whole-number scale when we're close, for perfectly crisp pixels
  const fl = Math.floor(s);
  if (fl >= 1 && s - fl < 0.15) s = fl;
  app.style.width = w + 'px'; app.style.height = h + 'px';
  app.style.transform = `translate(-50%, -50%) scale(${s})`;
  document.documentElement.style.setProperty('--ui-scale', s);
  document.documentElement.dataset.layout = mode;
  return mode;
}

// ---------- coordinates ----------
export function renderCoords(orientation, show) {
  const files = orientation === 'w' ? 'abcdefgh' : 'hgfedcba';
  const ranks = orientation === 'w' ? '87654321' : '12345678';
  const f = [...files].map(c => `<span>${c}</span>`).join('');
  const r = [...ranks].map(c => `<span>${c}</span>`).join('');
  $('#files-top').innerHTML = f; $('#files-bottom').innerHTML = f;
  $('#ranks-left').innerHTML = r; $('#ranks-right').innerHTML = r;
  $('#board-frame').classList.toggle('no-coords', !show);
}

// ---------- history ----------
export function renderHistory(history) {
  const ol = $('#history');
  const rows = [];
  for (let i = 0; i < history.length; i += 2) {
    const w = history[i], b = history[i + 1];
    const last = (j) => j === history.length - 1 ? ' last' : '';
    rows.push(`<li><span class="mv-no">${i / 2 + 1}.</span><span class="mv${last(i)}">${esc(w.san)}</span><span class="mv${b ? last(i + 1) : ''}">${b ? esc(b.san) : ''}</span></li>`);
  }
  ol.innerHTML = rows.join('') || '<li class="empty">No moves yet.</li>';
  ol.scrollTop = ol.scrollHeight;
}
const esc = (s) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// ---------- captured pieces ----------
export function renderTrays(history, playerColor, odds = 'none') {
  const capBy = { w: [], b: [] };
  for (const m of history) if (m.captured) capBy[m.color].push(m.captured);
  // promotions change material too
  let mat = { w: 0, b: 0 };
  for (const m of history) {
    if (m.captured) mat[m.color] += VAL[m.captured];
    if (m.promotion) mat[m.color] += VAL[m.promotion] - 1;
  }
  const ai = playerColor === 'w' ? 'b' : 'w';
  const tray = (color, el) => {
    const victims = capBy[color].slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    const vc = color === 'w' ? 'b' : 'w';
    const diff = mat[color] - mat[vc];
    const oddsNote = color !== playerColor && odds && odds !== 'none' ? `<span class="tray-odds">Odds: plays without her ${NAMES[odds].toLowerCase()}</span>` : '';
    el.innerHTML = `<span class="tray-label">${color === playerColor ? 'You captured' : 'Bishop captured'}</span>` + oddsNote +
      victims.map(p => `<img class="px cap" src="assets/chess-pieces/${vc}${p.toUpperCase()}.png" alt="${NAMES[p]}">`).join('') +
      (diff > 0 ? `<span class="adv">+${diff}</span>` : '');
  };
  tray(ai, $('#tray-top')); tray(playerColor, $('#tray-bottom'));
}

export function setStatus(text, tone = '') {
  const el = $('#status-pill'); el.textContent = text; el.dataset.tone = tone;
}

let toastT;
export function toast(text, ms = 1600) {
  const el = $('#board-toast');
  el.textContent = text; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- modals ----------
let openModal = null;
export function modal({ title, body, actions = [], cls = '', dismissable = true, onClose }) {
  closeModal();
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal frame-paper ${cls}" role="dialog" aria-modal="true" aria-label="${title || ''}">
      ${title ? `<h2 class="modal-title">${title}</h2>` : ''}
      <div class="modal-body"></div>
      <div class="modal-actions"></div>
    </div>`;
  const bodyEl = wrap.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
  const act = wrap.querySelector('.modal-actions');
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.cls || ''); b.textContent = a.label;
    b.addEventListener('click', () => { if (a.keepOpen) a.onClick?.(); else { closeModal(); a.onClick?.(); } });
    act.appendChild(b);
  }
  if (!actions.length) act.remove();
  if (dismissable) wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) { closeModal(); onClose?.(); } });
  root.appendChild(wrap);
  openModal = { wrap, onClose, dismissable };
  setTimeout(() => wrap.querySelector('.modal-actions .btn:last-child, .modal .btn')?.focus(), 30);
  return wrap;
}
export function closeModal() { if (openModal) { openModal.wrap.remove(); openModal = null; } }
export function isModalOpen() { return !!openModal; }
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openModal?.dismissable) { const c = openModal.onClose; closeModal(); c?.(); } });

export function confirmModal(title, text, okLabel = 'Yes') {
  return new Promise(res => modal({
    title, body: `<p>${text}</p>`, onClose: () => res(false),
    actions: [{ label: 'Cancel', cls: 'btn-dark', onClick: () => res(false) }, { label: okLabel, cls: 'btn-pink', onClick: () => res(true) }],
  }));
}

export function promotionModal(color) {
  return new Promise(res => {
    const box = document.createElement('div');
    box.className = 'promo-grid';
    for (const p of ['q', 'r', 'b', 'n']) {
      const b = document.createElement('button');
      b.className = 'promo-btn';
      b.innerHTML = `<img class="px" src="assets/chess-pieces/${color}${p.toUpperCase()}.png" alt=""><span>${NAMES[p]}</span>`;
      b.addEventListener('click', () => { closeModal(); res(p); });
      box.appendChild(b);
    }
    modal({ title: 'Promote your pawn', body: box, cls: 'modal-promo', onClose: () => res(null) });
  });
}

export function colorPicker(current) {
  const seg = document.createElement('div');
  seg.className = 'seg';
  seg.innerHTML = `
    <button data-v="w"><img class="px" src="assets/chess-pieces/wK.png" alt="">White</button>
    <button data-v="random"><span class="rand">?</span>Random</button>
    <button data-v="b"><img class="px" src="assets/chess-pieces/bK.png" alt="">Black</button>`;
  const set = (v) => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { seg.dataset.value = b.dataset.v; set(b.dataset.v); } });
  seg.dataset.value = current; set(current);
  return seg;
}

export function settingsModal(settings, audio, engineLabel, saveApi) {
  const s = settings;
  const body = document.createElement('div');
  body.className = 'settings';
  const think = [3, 6, 10, 20];
  body.innerHTML = `
    <div class="set-group"><div class="set-head">Sound</div>
      <label class="set-row"><span>Sound effects</span><input type="checkbox" data-k="sfx"></label>
      <label class="set-row"><span>Effects volume</span><input type="range" min="0" max="1" step="0.05" data-k="sfxVolume"></label>
      <label class="set-row"><span>Music</span><input type="checkbox" data-k="music"></label>
      <label class="set-row"><span>Music volume</span><input type="range" min="0" max="1" step="0.05" data-k="musicVolume"></label>
    </div>
    <div class="set-group"><div class="set-head">Opponent</div>
      <div class="set-row"><span>Thinking time per move</span><div class="seg seg-sm" data-k="thinkTime">${think.map(t => `<button data-v="${t}">${t}s</button>`).join('')}</div></div>
      <p class="set-note">Bishop always plays at full strength (Skill Level 20). More time lets her search deeper.<br><b>Engine:</b> <span class="eng"></span></p>
      <label class="set-row"><span>Opening variety <small>(picks among moves the engine rates equal)</small></span><input type="checkbox" data-k="openingVariety"></label>
    </div>
    <div class="set-group"><div class="set-head">Bishop</div>
      <div class="set-row"><span>Once married, she calls you her…</span><div class="seg seg-sm" data-ks="partnerTerm"><button data-v="husband">Husband</button><button data-v="wife">Wife</button><button data-v="neutral">Love</button></div></div>
    </div>
    <div class="set-group"><div class="set-head">Save data</div>
      <p class="set-note">Your progress with Bishop is stored only in this browser. To move it to another device, export it here and import it there.</p>
      <div class="save-btns"><button class="btn btn-dark" data-save="file">Export file</button><button class="btn btn-dark" data-save="code">Copy save code</button><button class="btn btn-dark" data-save="import">Import…</button></div>
    </div>
    <div class="set-group"><div class="set-head">Board & display</div>
      <label class="set-row"><span>Show legal moves</span><input type="checkbox" data-k="showLegal"></label>
      <label class="set-row"><span>Show coordinates</span><input type="checkbox" data-k="showCoords"></label>
      <label class="set-row"><span>Reduced motion</span><input type="checkbox" data-k="reducedMotion"></label>
      <div class="set-row"><span>Dialogue speed</span><div class="seg seg-sm" data-k="textSpeed"><button data-v="45">Slow</button><button data-v="26">Normal</button><button data-v="0">Instant</button></div></div>
    </div>`;
  body.querySelector('.eng').textContent = engineLabel;
  body.querySelectorAll('input').forEach(inp => {
    const k = inp.dataset.k;
    if (inp.type === 'checkbox') inp.checked = !!s.get(k); else inp.value = s.get(k);
    inp.addEventListener('input', () => { audio.unlock(); s.set(k, inp.type === 'checkbox' ? inp.checked : +inp.value); audio.applyVolumes(); if (inp.type === 'checkbox') audio.play('click'); });
  });
  body.querySelectorAll('.seg[data-k]').forEach(seg => {
    const k = seg.dataset.k;
    const mark = () => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.v === +s.get(k)));
    mark();
    seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; s.set(k, +b.dataset.v); mark(); audio.play('click'); });
  });
  body.querySelectorAll('.seg[data-ks]').forEach(seg => {
    const k = seg.dataset.ks;
    const mark = () => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === s.get(k)));
    mark();
    seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; s.set(k, b.dataset.v); mark(); audio.play('click'); });
  });
  body.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', () => {
    audio.play('click');
    if (b.dataset.save === 'file') saveApi?.exportFile();
    if (b.dataset.save === 'code') saveApi?.exportCode();
    if (b.dataset.save === 'import') importModal(saveApi);
  }));
  modal({ title: 'Settings', body, cls: 'modal-settings', actions: [{ label: 'Done' }] });
}

export function resultModal(result, game, { onRematch, onNew, onReview, summary, strings, relationship, afterLine }) {
  const won = result.playerWon, lost = result.aiWon;
  const title = won ? 'Victory!' : lost ? 'Defeat' : 'Draw';
  const stage = relationship ? relationship.stage : 1;
  const face = won ? (stage <= 2 ? 'teary' : stage === 3 ? 'blush' : 'content') : lost ? 'content' : 'sigh';
  const reason = {
    checkmate: won ? 'You delivered checkmate.' : 'Bishop delivered checkmate.',
    resignation: 'You resigned.',
    stalemate: 'Stalemate — no legal moves, but no check.',
    'threefold repetition': 'The same position occurred three times.',
    'fifty-move rule': 'Fifty moves without a capture or pawn move.',
    'insufficient material': 'Neither side can force checkmate.',
    draw: 'The game is drawn.',
  }[result.reason] || '';
  const moves = Math.ceil(game.chess.history().length / 2);
  let aff = '';
  if (summary && strings) {
    const items = summary.items.map(i => `<li><span>${esc(strings.rewards[i.key] || i.key)}</span><b class="${i.amount < 0 ? 'neg' : ''}">${i.amount > 0 ? '+' : ''}${i.amount || (i.amount === 0 ? '±0' : '')}</b></li>`).join('');
    const pctB = summary.before / 10, pctA = summary.after / 10;
    const up = summary.newStages?.length ? `<div class="stage-up"><img class="px" src="assets/ui/heart.png" alt=""> Your relationship has deepened: <b>${esc(strings.stages[summary.stageAfter].name)}</b></div>` : '';
    aff = `<div class="aff-result">
        <div class="aff-head"><span>Affection</span><b>${summary.total > 0 ? '+' + summary.total : '±0'}</b></div>
        <ul class="aff-items">${items}</ul>
        <div class="aff-bar big"><i style="--from:${pctB}%;--to:${pctA}%"></i>${barTicks()}</div>
        <div class="aff-foot"><span>${summary.after} / 1000</span><span>${esc(strings.stages[summary.stageAfter].name)}</span></div>
        ${up}
      </div>`;
  }
  const said = afterLine ? `<p class="result-said">"${esc(afterLine)}"</p>` : '';
  const body = `<div class="result ${won ? 'won' : lost ? 'lost' : 'drawn'}">
      <div class="result-face"><img class="px" src="assets/character/face-${face}.png" alt=""></div>
      <div class="result-text"><div class="result-reason">${reason}</div><div class="result-meta">${moves} move${moves === 1 ? '' : 's'} played</div>${said}</div>
    </div>${aff}`;
  const hasEvent = summary?.newStages?.length;
  modal({
    title, body, cls: 'modal-result ' + (won ? 'is-win' : lost ? 'is-loss' : 'is-draw'), dismissable: !hasEvent,
    actions: hasEvent
      ? [{ label: 'Continue ♥', cls: 'btn-pink', onClick: onReview }]
      : [{ label: 'Review Board', cls: 'btn-dark', onClick: onReview }, { label: 'New Game', cls: 'btn-dark', onClick: onNew }, { label: 'Rematch', cls: 'btn-pink', onClick: onRematch }],
    onClose: onReview,
  });
}

export const barTicks = () => [10, 30, 55, 80].map(p => `<s style="left:${p}%"></s>`).join('');

// ---------- relationship card ----------
const STAGE_FACE = { 1: 'neutral', 2: 'attentive', 3: 'blush', 4: 'content', 5: 'bride-content' };
export function renderRelationship(rel, strings) {
  const s = rel.stage, info = strings.stages[s];
  $('#rel-face').src = `assets/character/face-${STAGE_FACE[s]}.png`;
  $('#rel-stage').textContent = info.name;
  $('#rel-stage').dataset.stage = s;
  $('#aff-fill').style.width = (rel.affection / 10) + '%';
  $('#aff-num').textContent = `${rel.affection} / 1000`;
  const next = [null, 100, 300, 550, 800][s];
  $('#aff-next').textContent = next ? `Next at ${next}` : 'Devoted';
  $('#rel-quote').textContent = '"' + info.quote + '"';
  $('#card-ai').dataset.stage = s;
}

export function journalModal(rel, strings, { onReplay }) {
  const s = rel.stage, st = rel.stats;
  const stagesHtml = [1, 2, 3, 4, 5].map(n => {
    const reached = n <= s, info = strings.stages[n];
    const min = [0, 0, 100, 300, 550, 800][n];
    return `<li class="${reached ? 'on' : 'locked'} ${n === s ? 'cur' : ''}">
      <span class="jn">${n}</span>
      <div><b>${reached ? esc(info.name) : '???'}</b><small>${reached ? esc(info.desc) : `Reached at ${min} affection`}</small></div></li>`;
  }).join('');
  const mem = rel.data.milestones.slice().reverse().map(m => {
    const t = strings.memories[m.id]; if (!t) return '';
    const ev = /^stage-(\d)$/.exec(m.id);
    return `<li><div class="mem-date">${esc(m.date)}</div><div class="mem-body"><b>${esc(t.title)}</b><small>${esc(t.text)}</small></div>
      ${ev ? `<button class="btn btn-dark mem-replay" data-stage="${ev[1]}">Replay</button>` : ''}</li>`;
  }).join('') || '<li class="empty">No memories yet. Play a game with her.</li>';
  const body = document.createElement('div');
  body.className = 'journal';
  body.innerHTML = `
    <div class="j-head">
      <div class="result-face"><img class="px" src="assets/character/face-${STAGE_FACE[s]}.png" alt=""></div>
      <div class="j-meta">
        <div class="j-name">Bishop <span class="rel-stage" data-stage="${s}">${esc(strings.stages[s].name)}</span></div>
        <div class="aff-bar big"><i style="width:${rel.affection / 10}%"></i>${barTicks()}</div>
        <div class="aff-foot"><span>Affection ${rel.affection} / 1000</span><span>${esc(strings.stages[s].status)}</span></div>
        <p class="j-quote">"${esc(strings.stages[s].quote)}"</p>
      </div>
    </div>
    ${s === 5 ? '<div class="stage-up"><img class="px" src="assets/ui/heart.png" alt=""> Every memory is unlocked. Replay any moment you shared.</div>' : ''}
    <div class="j-cols">
      <div><div class="set-head">Relationship</div><ol class="j-stages">${stagesHtml}</ol>
        <div class="set-head" style="margin-top:12px">Together</div>
        <div class="j-stats">
          <span>Games<b>${st.games}</b></span><span>Wins<b>${st.wins}</b></span><span>Losses<b>${st.losses}</b></span><span>Draws<b>${st.draws}</b></span>
          <span>Best streak<b>${st.bestWinStreak}</b></span><span>First met<b>${esc(st.firstPlayed || '—')}</b></span>
        </div>
        <p class="set-note">Wins +20 (at odds: knight +16, rook +13, queen +10) · draws +10 · losses +5 · brilliant or comeback wins +5 each · long games (40+ moves) +5. Games under 10 moves don't count.</p>
      </div>
      <div><div class="set-head">Memories</div><ul class="j-mem">${mem}</ul></div>
    </div>`;
  body.querySelectorAll('.mem-replay').forEach(b => b.addEventListener('click', () => { closeModal(); onReplay(+b.dataset.stage); }));
  modal({ title: 'Memory Book', body, cls: 'modal-journal', actions: [{ label: 'Close' }] });
}

export function oddsPicker(current) {
  const seg = document.createElement('div');
  seg.className = 'seg seg-sm odds-seg';
  seg.innerHTML = `
    <button data-v="none">Even</button>
    <button data-v="n"><img class="px" src="assets/chess-pieces/bN.png" alt="">Knight</button>
    <button data-v="r"><img class="px" src="assets/chess-pieces/bR.png" alt="">Rook</button>
    <button data-v="q"><img class="px" src="assets/chess-pieces/bQ.png" alt="">Queen</button>`;
  const set = (v) => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { seg.dataset.value = b.dataset.v; set(b.dataset.v); } });
  seg.dataset.value = current || 'none'; set(seg.dataset.value);
  return seg;
}

// ---------- tooltips for icon buttons ----------
export function initTooltips() {
  const tip = $('#tooltip');
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t || e.pointerType === 'touch') { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip; tip.hidden = false;
    const r = t.getBoundingClientRect();
    tip.style.left = Math.round(r.left + r.width / 2) + 'px'; tip.style.top = Math.round(r.top - 8) + 'px';
  });
  document.addEventListener('pointerout', (e) => { if (e.target.closest('[data-tip]')) tip.hidden = true; });
  document.addEventListener('pointerdown', () => { tip.hidden = true; }, true);
}

// ---------- save transfer ----------
export function saveCodeModal(code, copied) {
  const body = document.createElement('div');
  body.innerHTML = `<p>${copied ? 'Copied to your clipboard.' : 'Select and copy this code.'} Paste it into <b>Settings → Import…</b> on your other device.</p>
    <textarea class="save-code" readonly></textarea>`;
  const ta = body.querySelector('textarea'); ta.value = code;
  modal({ title: 'Save code', body, actions: [{ label: 'Done' }] });
  setTimeout(() => { ta.focus(); ta.select(); }, 50);
}

function importModal(saveApi) {
  const body = document.createElement('div');
  body.innerHTML = `<p>Choose an exported save file, or paste a save code. Your current progress in this browser will be <b>replaced</b> (a backup copy is kept in this browser).</p>
    <input type="file" accept=".json,application/json" class="save-file">
    <textarea class="save-code" placeholder="…or paste a save code here"></textarea>
    <p class="import-msg set-note"></p>`;
  const msg = body.querySelector('.import-msg');
  let preview = null;
  const show = async (text) => {
    try { preview = saveApi.inspect(text); msg.textContent = `Found: Bishop — ${preview.stageName}, ${preview.data.affection} affection, ${preview.data.stats.games} games (exported ${preview.exportedAt ? preview.exportedAt.slice(0, 10) : 'unknown date'}).`; msg.dataset.ok = '1'; }
    catch (e) { preview = null; msg.textContent = e.message; msg.dataset.ok = ''; }
  };
  body.querySelector('.save-file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) show(await f.text()); });
  body.querySelector('textarea').addEventListener('input', (e) => { if (e.target.value.trim()) show(e.target.value.trim()); });
  modal({
    title: 'Import save', body,
    actions: [{ label: 'Cancel', cls: 'btn-dark' }, { label: 'Import', cls: 'btn-pink', keepOpen: true, onClick: () => { if (!preview) { msg.textContent = msg.textContent || 'Choose a file or paste a code first.'; return; } closeModal(); saveApi.apply(preview); } }],
  });
}
