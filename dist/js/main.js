// Bootstrap: wires the engine, game rules, board, character, relationship, audio and UI.
import { ChessEngine } from './chess-engine.js';
import { Game } from './game.js';
import { Chessboard } from './chessboard.js';
import { CharacterDirector, preloadCharacterAssets } from './character.js';
import { Relationship } from './relationship.js';
import { EventPlayer } from './events.js';
import { Audio } from './audio.js';
import { Settings } from './settings.js';
import * as UI from './ui.js';
import strings from './i18n/en.js';
import { Relationship as RelationshipClass } from './relationship.js';

const $ = (s) => document.querySelector(s);
const settings = new Settings();
const audio = new Audio(settings);
const engine = new ChessEngine('engine/');
const game = new Game(engine, settings);
const rel = new Relationship();
window.__game = game; // handy for debugging in the console

// ---------------- board ----------------
const board = new Chessboard($('#board'), {
  canInteract: () => (game.isPlayerTurn && !character.inIntro && !UI.isModalOpen() && !events.isPlaying) ? game.playerColor : null,
  legalMoves: (sq) => game.legalMovesFrom(sq),
  pieceAt: (sq) => game.chess.get(sq),
  onSelect: () => { audio.play('select'); character.onSelect(); },
  onDeselect: () => character.onDeselect(),
  onInvalid: (from, to, reason) => {
    character.onInvalid(reason);
    if (reason === 'not-your-turn') {
      if (game.status === 'over') UI.toast('The game is over');
      else if (game.aiThinking) UI.toast('Bishop is thinking…');
    } else { audio.play('illegal'); UI.toast('Illegal move', 1000); }
  },
  onMoveAttempt: async (from, to) => {
    let promo;
    if (game.needsPromotion(from, to)) {
      promo = await UI.promotionModal(game.playerColor);
      if (!promo) { syncBoard(); return; }
    }
    const move = game.playerMove(from, to, promo);
    if (!move) { audio.play('illegal'); board.flashInvalid(to); UI.toast('Illegal move', 1000); }
  },
});
$('#board').addEventListener('pointerdown', () => audio.unlock(), true);

// ---------------- character & events ----------------
const character = window.__character = new CharacterDirector({
  actor: $('#actor'), pose: $('#pose'), emote: $('#emote'), face: $('#face'), portrait: $('#portrait'),
  statusEl: $('#char-status'), text: $('#dialogue-text'), dialogueBox: $('#dialogue'), stageInner: $('.stage-inner'),
}, game, settings, audio, rel);

const events = new EventPlayer($('#event-root'), { audio, strings, settings, fill: (t) => character.dialogue.fill(t) });

/** Play every stage-up event that has been reached but not completed, in order. */
async function playPendingEvents() {
  for (const s of rel.pendingEvents()) {
    await events.play(s);
    rel.markEventSeen(s);
    applyStage();
  }
}

function applyStage() {
  UI.renderRelationship(rel, strings);
  character.refreshStyle();
  audio.setSong(rel.stage >= 3 ? 'waltzWarm' : 'waltz');
  document.documentElement.dataset.stage = rel.stage;
  const ir = $('#intro-rel');
  if (ir) ir.innerHTML = `<img class="px" src="assets/ui/heart.png" alt=""> Bishop · <b>${strings.stages[rel.stage].name}</b> · ${rel.affection} / 1000`;
}
rel.onChange(() => UI.renderRelationship(rel, strings));

// ---------------- game events → board / UI / audio ----------------
function kingSquare(color) {
  const b = game.chess.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const p = b[r][f]; if (p && p.type === 'k' && p.color === color) return 'abcdefgh'[f] + (8 - r); }
  return null;
}

function syncBoard() {
  board.setPosition(game.chess.board());
  const hist = game.chess.history({ verbose: true });
  const last = hist[hist.length - 1] || null;
  board.setHighlights({ lastMove: last, check: game.chess.inCheck() ? kingSquare(game.chess.turn()) : null });
  UI.renderHistory(hist);
  UI.renderTrays(hist, game.playerColor, game.odds);
  updateStatus();
  updateButtons();
}

function updateStatus() {
  const g = game;
  const yourTurn = g.chess.turn() === g.playerColor;
  $('#app').classList.toggle('ai-thinking', g.aiThinking && g.status === 'playing');
  $('#card-ai').classList.toggle('active', g.status === 'playing' && !yourTurn);
  $('#card-player').classList.toggle('active', g.status === 'playing' && yourTurn);
  if (g.status === 'over') {
    const r = g.result;
    const t = r.playerWon ? 'You win' : r.aiWon ? 'Bishop wins' : 'Draw';
    UI.setStatus(`${t} · ${r.reason}`, r.playerWon ? 'good' : r.aiWon ? 'bad' : '');
    $('#turn-text').textContent = r.playerWon ? 'Victory' : r.aiWon ? 'Defeated' : 'Draw';
    return;
  }
  if (g.status !== 'playing') { UI.setStatus('—'); return; }
  const check = g.chess.inCheck();
  if (yourTurn) {
    UI.setStatus(check ? 'Check! Your move' : 'Your move', check ? 'bad' : 'good');
    $('#turn-text').textContent = check ? 'In check — your move' : 'Your move';
  } else {
    UI.setStatus(check ? 'Check! Bishop is thinking…' : 'Bishop is thinking…', check ? 'good' : '');
    $('#turn-text').textContent = 'Waiting…';
  }
}

function updateButtons() {
  const busy = character.inIntro || events.isPlaying;
  $('#btn-undo').disabled = !game.canUndo() || busy;
  $('#btn-resign').disabled = game.status !== 'playing' || busy;
  $('#btn-restart').disabled = busy;
  $('#btn-new').disabled = busy;
}

game.on('reset', () => {
  board.cancelAnimations();
  board.clearSelection();
  board.setOrientation(game.playerColor);
  UI.renderCoords(game.playerColor, settings.get('showCoords'));
  $('#ai-chip').dataset.c = game.aiColor; $('#player-chip').dataset.c = game.playerColor;
  $('#you-king').src = `assets/chess-pieces/${game.playerColor}K.png`;
  syncBoard();
});

game.on('move', async (info) => {
  board.clearSelection();
  const hist = game.chess.history({ verbose: true });
  await board.animateMove(info.move, () => game.chess.board(), { duration: info.by === 'ai' ? 260 : 170 });
  if (info.mate) audio.play('mate');
  else if (info.check) audio.play('check');
  else if (info.promotion) audio.play('promote');
  else if (info.captured) audio.play('capture');
  else if (info.castle) audio.play('castle');
  else audio.play('move');
  if (game.chess.history().length === hist.length) syncBoard();
  if (info.check && !info.mate) UI.toast('Check!', 1100);
});

game.on('thinkStart', updateStatus);
game.on('thinkEnd', updateStatus);
game.on('aiQueued', updateStatus);
game.on('undo', () => { board.cancelAnimations(); syncBoard(); UI.toast('Move taken back', 1100); });
game.on('engineFallback', () => {
  $('#engine-label').textContent = 'Fallback AI (engine failed)';
  $('#engine-dot').dataset.s = 'error';
  UI.toast('Stockfish failed — using a basic fallback AI', 3000);
});
game.on('engineRecovered', () => UI.toast('Stockfish is back online', 1800));

game.on('gameOver', (r) => {
  syncBoard();
  if (r.reason === 'checkmate') { const k = kingSquare(game.chess.turn()); if (k) board.checkmateFx(k); }
  // Affection is recorded immediately (once per match id) so a refresh can't lose or repeat it.
  const result = r.playerWon ? 'win' : r.aiWon ? 'loss' : 'draw';
  const summary = r.match ? rel.recordMatch({ ...r.match, result, reason: r.reason }) : null;
  setTimeout(() => audio.play(r.playerWon ? 'win' : r.aiWon ? 'lose' : 'draw'), 600);
  setTimeout(() => showResult(r, summary), r.reason === 'resignation' ? 900 : 2300);
});

function showResult(r, summary) {
  if (game.status !== 'over' || game.result !== r) return;
  const after = async (action) => {
    if (rel.pendingEvents().length) { updateButtons(); await playPendingEvents(); updateButtons(); }
    if (action === 'rematch') startMatch(game.playerColor, { rematch: true, odds: game.odds });
    else if (action === 'new') newGameDialog();
    else { UI.renderRelationship(rel, strings); character.afterMatch(); }
  };
  UI.resultModal(r, game, {
    summary, strings, relationship: rel, afterLine: character.dialogue.lastText,
    onRematch: () => after('rematch'),
    onNew: () => after('new'),
    onReview: () => after('review'),
  });
}

// ---------------- engine status ----------------
engine.on('status', ({ state, label, error }) => {
  const dot = $('#engine-dot'), lab = $('#engine-label'), intro = $('#intro-engine');
  const introText = (t) => { if (intro) { intro.dataset.s = state; intro.lastElementChild.textContent = t; } };
  dot.dataset.s = state;
  if (state === 'loading') { lab.textContent = 'Engine loading…'; introText('Preparing the engine…'); }
  if (state === 'ready') {
    lab.textContent = label; $('#ai-sub').textContent = label;
    introText('Engine ready · ' + label + ' · full strength');
  }
  if (state === 'error') { lab.textContent = 'Engine error'; introText('Engine failed to load — a basic fallback AI will be used.'); console.error(error); }
});

// ---------------- match flow ----------------
function resolveColor(c) { return c === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : c; }

async function startMatch(colorPref, { rematch = false, odds = settings.get('odds') } = {}) {
  UI.closeModal();
  if (rel.pendingEvents().length) await playPendingEvents();
  await game.newGame(resolveColor(colorPref), odds);
  rel.noteMatchStart();
  character.inIntro = true; updateButtons();
  await character.intro({ rematch });
  updateButtons();
  game.start();
  updateStatus();
}

function newGameDialog() {
  const picker = UI.colorPicker(settings.get('playerColor'));
  const odds = UI.oddsPicker(settings.get('odds'));
  const body = document.createElement('div');
  body.innerHTML = '<p>Choose your colour for the next game.</p>';
  body.appendChild(picker);
  const p2 = document.createElement('div');
  p2.innerHTML = '<div class="field-label" style="margin-top:16px">Handicap — Bishop plays without a piece</div>';
  p2.appendChild(odds);
  const note = document.createElement('p'); note.className = 'set-note';
  note.textContent = 'She still plays at full strength; only the starting position changes. A win at odds earns a little less affection (knight +16, rook +13, queen +10 instead of +20).';
  p2.appendChild(note);
  body.appendChild(p2);
  UI.modal({
    title: 'New Game', body,
    actions: [{ label: 'Cancel', cls: 'btn-dark' }, {
      label: 'Start', cls: 'btn-pink', onClick: () => {
        settings.set('playerColor', picker.dataset.value);
        settings.set('odds', odds.dataset.value);
        startMatch(picker.dataset.value, { rematch: true, odds: odds.dataset.value });
      },
    }],
  });
}

// ---------------- controls ----------------
const click = (id, fn) => $(id).addEventListener('click', (e) => { audio.unlock(); audio.play('click'); fn(e); });

click('#btn-new', async () => {
  if (game.status === 'playing' && game.chess.history().length > 0) {
    if (!(await UI.confirmModal('Start a new game?', 'The current game will be abandoned. Abandoned games earn no affection.', 'New game'))) return;
  }
  newGameDialog();
});
click('#btn-restart', async () => {
  if (game.status === 'playing' && game.chess.history().length > 0) {
    if (!(await UI.confirmModal('Restart the game?', 'This game will be abandoned (no affection) and a new one will start with the same settings.', 'Restart'))) return;
  }
  startMatch(game.playerColor, { rematch: true, odds: game.odds });
});
click('#btn-undo', async () => { await game.undo(); });
click('#btn-resign', async () => {
  if (game.status !== 'playing') return;
  if (await UI.confirmModal('Resign?', 'Bishop will be very pleased with herself.', 'Resign')) game.resign();
});
click('#btn-sound', () => {
  const on = !(settings.get('sfx') || settings.get('music'));
  settings.set('sfx', on); settings.set('music', on);
  audio.applyVolumes(); updateSoundIcon();
  if (on) audio.play('click');
});
// ---- Export / Import save (progress stays in this browser unless the player moves it) ----
const encodeSave = (obj) => 'BISHOP1:' + btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
const decodeSave = (text) => {
  text = text.trim();
  if (text.startsWith('BISHOP1:')) text = decodeURIComponent(escape(atob(text.slice(8).replace(/\s+/g, ''))));
  return JSON.parse(text);
};
const saveApi = {
  exportFile() {
    const blob = new Blob([JSON.stringify(rel.exportData(settings.values), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bishop-chess-save-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    UI.toast('Save file exported', 1600);
  },
  async exportCode() {
    const code = encodeSave(rel.exportData(settings.values));
    let copied = false;
    try { await navigator.clipboard.writeText(code); copied = true; } catch { }
    UI.saveCodeModal(code, copied);
  },
  inspect(text) {
    let obj;
    try { obj = decodeSave(text); } catch { throw new Error('That file or code could not be read.'); }
    const p = RelationshipClass.inspectImport(obj);
    p.stageName = strings.stages[p.stage].name;
    return p;
  },
  async apply(preview) {
    rel.importData(preview);
    settings.importValues(preview.settings);
    UI.toast('Save imported — reloading…', 1500);
    setTimeout(() => location.reload(), 900);
  },
};
click('#btn-settings', () => UI.settingsModal(settings, audio, engine.label, saveApi));
click('#btn-intro-settings', () => UI.settingsModal(settings, audio, engine.label, saveApi));

const openJournal = () => {
  if (events.isPlaying) return;
  audio.unlock(); audio.play('click');
  UI.journalModal(rel, strings, { onReplay: (s) => { if (!game.aiThinking || game.status !== 'playing') events.play(s, { replay: true }); else UI.toast('Finish her turn first', 1400); } });
};
$('#card-ai').addEventListener('click', openJournal);
$('#card-ai').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openJournal(); } });

function updateSoundIcon() { $('#btn-sound').classList.toggle('muted', !(settings.get('sfx') || settings.get('music'))); }

settings.onChange((k, v) => {
  if (k === 'showLegal') board.showLegal = v;
  if (k === 'showCoords') UI.renderCoords(game.playerColor, v);
  if (k === 'reducedMotion') document.documentElement.classList.toggle('reduced-motion', v);
  if (k === 'sfx' || k === 'music') updateSoundIcon();
});

window.addEventListener('keydown', (e) => {
  if (UI.isModalOpen() || events.isPlaying || e.target.matches('input')) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); game.undo(); }
  if (e.key === 'Escape') board.clearSelection();
});

// ---------------- intro screen ----------------
const introSeg = $('#intro-color');
const markIntro = () => introSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === settings.get('playerColor')));
introSeg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; audio.unlock(); audio.play('click'); settings.set('playerColor', b.dataset.v); markIntro(); });
markIntro();

click('#btn-begin', async () => {
  $('#intro').classList.add('leaving');
  $('#app').setAttribute('aria-hidden', 'false');
  setTimeout(() => $('#intro').remove(), 600);
  startMatch(settings.get('playerColor'));
});

// ---------------- boot ----------------
board.showLegal = settings.get('showLegal');
document.documentElement.classList.toggle('reduced-motion', settings.get('reducedMotion'));
updateSoundIcon();
UI.initTooltips();
UI.fitLayout();
window.addEventListener('resize', () => UI.fitLayout());
window.addEventListener('orientationchange', () => setTimeout(() => UI.fitLayout(), 250));

// Offline support / install as an app (only on the real https site, never on localhost dev).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service worker not registered:', err));
}
UI.renderCoords('w', settings.get('showCoords'));
applyStage();
syncBoard();
preloadCharacterAssets();
engine.init().catch(() => { /* reported through status; game falls back if needed */ });

// Development-only tools: require ?dev in the URL AND a local host. The file is stripped
// from release builds by tools/build_release.py, so the import simply fails there.
if (new URLSearchParams(location.search).has('dev') && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  import('./dev-tools.js').then(m => m.install({ game, rel, events, character, applyStage, playPendingEvents, strings, UI })).catch(() => { });
}
