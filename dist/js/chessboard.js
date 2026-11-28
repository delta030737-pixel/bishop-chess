// Interactive pixel-art chessboard: click-to-move, drag-and-drop, legal-move markers,
// last-move / check highlights, animated moves and capture particles.
const FILES = 'abcdefgh';

export class Chessboard {
  constructor(root, { onMoveAttempt, onSelect, onDeselect, onInvalid, canInteract, legalMoves, pieceAt }) {
    this.root = root;
    this.cb = { onMoveAttempt, onSelect, onDeselect, onInvalid, canInteract, legalMoves, pieceAt };
    this.orientation = 'w';
    this.selected = null;
    this.legal = [];
    this.pieceEls = new Map(); // square -> img
    this.showLegal = true;
    this._build();
  }

  _build() {
    this.root.innerHTML = '';
    this.root.classList.add('board');
    this.sqLayer = document.createElement('div'); this.sqLayer.className = 'sq-layer';
    this.pieceLayer = document.createElement('div'); this.pieceLayer.className = 'piece-layer';
    this.fxLayer = document.createElement('div'); this.fxLayer.className = 'fx-layer';
    this.root.append(this.sqLayer, this.pieceLayer, this.fxLayer);
    this.squares = new Map();
    for (let i = 0; i < 64; i++) {
      const el = document.createElement('div');
      el.className = 'sq';
      el.setAttribute('role', 'gridcell');
      this.sqLayer.appendChild(el);
    }
    this._layoutSquares();
    this.root.addEventListener('pointerdown', (e) => this._down(e));
    window.addEventListener('pointermove', (e) => this._move(e));
    window.addEventListener('pointerup', (e) => this._up(e));
    window.addEventListener('pointercancel', () => this._cancelDrag());
    this.root.addEventListener('pointerleave', () => this._hover(null));
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _layoutSquares() {
    this.squares.clear();
    [...this.sqLayer.children].forEach((el, i) => {
      const r = Math.floor(i / 8), f = i % 8;
      const sq = this.orientation === 'w' ? FILES[f] + (8 - r) : FILES[7 - f] + (r + 1);
      const light = (r + f) % 2 === 0;
      el.dataset.sq = sq;
      el.className = 'sq ' + (light ? 'light' : 'dark');
      // pick a stable texture variant for a hand-made look
      const v = (sq.charCodeAt(0) * 7 + sq.charCodeAt(1) * 13) % 3;
      el.dataset.v = v;
      el.setAttribute('aria-label', sq);
      this.squares.set(sq, el);
    });
  }

  setOrientation(color) {
    if (color === this.orientation) return;
    this.orientation = color;
    this._layoutSquares();
    this.pieceEls.forEach((img, sq) => this._place(img, sq));
  }

  squareXY(sq) {
    const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
    return this.orientation === 'w' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
  }

  _place(img, sq) {
    const { x, y } = this.squareXY(sq);
    img.style.setProperty('--x', x); img.style.setProperty('--y', y);
    img.dataset.sq = sq;
  }

  _pieceImg(code) {
    const img = document.createElement('img');
    img.className = 'piece';
    img.src = `assets/chess-pieces/${code}.png`;
    img.alt = code;
    img.draggable = false;
    img.dataset.code = code;
    return img;
  }

  /** Reconcile the piece layer with a chess.js board() array. */
  setPosition(board) {
    if (typeof board === 'function') board = board();
    const want = new Map();
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (p) want.set(FILES[f] + (8 - r), p.color + p.type.toUpperCase());
    }
    for (const [sq, img] of this.pieceEls) {
      if (want.get(sq) !== img.dataset.code) { img.remove(); this.pieceEls.delete(sq); }
    }
    // sweep any orphaned images (safety net)
    const live = new Set(this.pieceEls.values());
    for (const el of [...this.pieceLayer.children]) if (!live.has(el) && !el.classList.contains('captured-out')) el.remove();
    for (const [sq, code] of want) {
      if (!this.pieceEls.has(sq)) {
        const img = this._pieceImg(code);
        this._place(img, sq);
        this.pieceLayer.appendChild(img);
        this.pieceEls.set(sq, img);
      }
    }
  }

  /** Cancel in-flight move animations (e.g. on reset / undo). */
  cancelAnimations() {
    this.gen = (this.gen || 0) + 1;
    this.pieceLayer.querySelectorAll('.moving').forEach(el => el.classList.remove('moving'));
  }

  /** Animate a chess.js move object, then reconcile with the live board (getBoard()). */
  animateMove(move, getBoard, { duration = 180 } = {}) {
    return new Promise((resolve) => {
      const gen = this.gen = (this.gen || 0) + 1;
      const img = this.pieceEls.get(move.from);
      const finish = () => { if (gen === this.gen) this.setPosition(getBoard); resolve(); };
      if (!img) { finish(); return; }
      // captured piece (en passant captures on a different square)
      let capSq = move.flags.includes('e') ? move.to[0] + move.from[1] : (move.captured ? move.to : null);
      if (capSq) {
        const cap = this.pieceEls.get(capSq);
        if (cap) { this.pieceEls.delete(capSq); this._burst(capSq, move.color === 'w' ? 'dark' : 'light'); setTimeout(() => cap.remove(), duration * 0.6); cap.classList.add('captured-out'); }
      }
      this.pieceEls.delete(move.from);
      const occupant = this.pieceEls.get(move.to);
      if (occupant && occupant !== img) occupant.remove();
      img.classList.add('moving');
      img.style.setProperty('--dur', duration + 'ms');
      this._place(img, move.to);
      this.pieceEls.set(move.to, img);
      // castling rook
      if (move.flags.includes('k') || move.flags.includes('q')) {
        const rank = move.from[1];
        const [rf, rt] = move.flags.includes('k') ? ['h' + rank, 'f' + rank] : ['a' + rank, 'd' + rank];
        const rook = this.pieceEls.get(rf);
        if (rook) { const occ = this.pieceEls.get(rt); if (occ && occ !== rook) occ.remove(); this.pieceEls.delete(rf); rook.classList.add('moving'); rook.style.setProperty('--dur', duration + 'ms'); this._place(rook, rt); this.pieceEls.set(rt, rook); }
      }
      setTimeout(() => {
        img.classList.remove('moving');
        this.pieceLayer.querySelectorAll('.moving').forEach(el => el.classList.remove('moving'));
        img.classList.add('landed');
        setTimeout(() => img.classList.remove('landed'), 160);
        finish();
      }, duration + 20);
    });
  }

  _burst(sq, tone) {
    const { x, y } = this.squareXY(sq);
    const box = document.createElement('div');
    box.className = 'burst';
    box.style.setProperty('--x', x); box.style.setProperty('--y', y);
    const colors = tone === 'dark' ? ['#3a3346', '#7d7298', '#f0a8c8'] : ['#f3ead9', '#c9bfe8', '#f0a8c8'];
    for (let i = 0; i < 10; i++) {
      const p = document.createElement('i');
      const a = (Math.PI * 2 * i) / 10 + Math.random() * 0.4;
      const d = 22 + Math.random() * 18;
      p.style.setProperty('--dx', Math.round(Math.cos(a) * d / 2) * 2 + 'px');
      p.style.setProperty('--dy', Math.round(Math.sin(a) * d / 2) * 2 + 'px');
      p.style.background = colors[i % colors.length];
      box.appendChild(p);
    }
    this.fxLayer.appendChild(box);
    setTimeout(() => box.remove(), 600);
  }

  checkmateFx(sq) {
    const { x, y } = this.squareXY(sq);
    const el = document.createElement('div');
    el.className = 'mate-fx'; el.style.setProperty('--x', x); el.style.setProperty('--y', y);
    this.fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  setHighlights({ lastMove = null, check = null } = {}) {
    for (const el of this.squares.values()) el.classList.remove('last-from', 'last-to', 'check');
    if (lastMove) { this.squares.get(lastMove.from)?.classList.add('last-from'); this.squares.get(lastMove.to)?.classList.add('last-to'); }
    if (check) this.squares.get(check)?.classList.add('check');
  }

  select(sq) {
    this.clearSelection();
    this.selected = sq;
    this.legal = this.cb.legalMoves(sq);
    this.squares.get(sq)?.classList.add('selected');
    this.pieceEls.get(sq)?.classList.add('lifted');
    if (this.showLegal) for (const m of this.legal) this.squares.get(m.to)?.classList.add(m.captured ? 'legal-cap' : 'legal');
    this.cb.onSelect?.(sq, this.legal);
  }

  clearSelection() {
    if (this.selected) this.pieceEls.get(this.selected)?.classList.remove('lifted');
    for (const el of this.squares.values()) el.classList.remove('selected', 'legal', 'legal-cap', 'hover');
    const had = !!this.selected;
    this.selected = null; this.legal = [];
    if (had) this.cb.onDeselect?.();
  }

  flashInvalid(sq) {
    const el = this.squares.get(sq); if (!el) return;
    el.classList.remove('invalid'); void el.offsetWidth; el.classList.add('invalid');
    setTimeout(() => el.classList.remove('invalid'), 420);
    const img = this.pieceEls.get(this.selected || sq);
    if (img) { img.classList.remove('shake'); void img.offsetWidth; img.classList.add('shake'); setTimeout(() => img.classList.remove('shake'), 360); }
  }

  _sqFromPoint(cx, cy) {
    const r = this.root.getBoundingClientRect();
    const x = Math.floor(((cx - r.left) / r.width) * 8), y = Math.floor(((cy - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return this.orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  }

  _hover(sq) {
    if (this._hoverSq === sq) return;
    if (this._hoverSq) this.squares.get(this._hoverSq)?.classList.remove('hover');
    this._hoverSq = sq;
    if (sq) this.squares.get(sq)?.classList.add('hover');
  }

  _down(e) {
    if (e.button !== 0) return;
    const sq = this._sqFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    e.preventDefault();
    const interact = this.cb.canInteract();
    const piece = this.cb.pieceAt(sq);
    const own = piece && interact && piece.color === interact;
    if (this.selected && this.legal.some(m => m.to === sq)) {
      // click-to-move
      const from = this.selected;
      this.clearSelection();
      this.cb.onMoveAttempt(from, sq);
      return;
    }
    if (own) {
      const wasSelected = this.selected === sq;
      if (!wasSelected) this.select(sq);
      const img = this.pieceEls.get(sq);
      const rect = this.root.getBoundingClientRect();
      this.drag = { from: sq, img, startX: e.clientX, startY: e.clientY, active: false, scale: rect.width / this.root.offsetWidth, wasSelected };
      return;
    }
    if (this.selected) {
      const from = this.selected;
      this.clearSelection();
      if (piece && interact && piece.color !== interact || !piece) { this.cb.onInvalid?.(from, sq); this.flashInvalid(sq); }
      return;
    }
    if (piece && !interact) this.cb.onInvalid?.(null, sq, 'not-your-turn');
  }

  _move(e) {
    const d = this.drag;
    if (!d) { if (e.target && this.root.contains(e.target)) this._hover(this._sqFromPoint(e.clientX, e.clientY)); return; }
    const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
    if (!d.active && Math.hypot(dx, dy) > 5) { d.active = true; d.img?.classList.add('dragging'); this.root.classList.add('is-dragging'); }
    if (d.active && d.img) {
      d.img.style.setProperty('--drag-x', Math.round(dx / d.scale) + 'px');
      d.img.style.setProperty('--drag-y', Math.round(dy / d.scale) + 'px');
      this._hover(this._sqFromPoint(e.clientX, e.clientY));
    }
  }

  _up(e) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this._hover(null);
    this.root.classList.remove('is-dragging');
    if (d.img) { d.img.classList.remove('dragging'); d.img.style.removeProperty('--drag-x'); d.img.style.removeProperty('--drag-y'); }
    if (!d.active) {
      // a plain click on an already-selected piece toggles it off
      if (d.wasSelected) this.clearSelection();
      return;
    }
    const to = this._sqFromPoint(e.clientX, e.clientY);
    if (!to || to === d.from) return; // dropped back: keep selection
    if (this.legal.some(m => m.to === to)) { this.clearSelection(); this.cb.onMoveAttempt(d.from, to); }
    else { this.cb.onInvalid?.(d.from, to); this.flashInvalid(to); }
  }

  _cancelDrag() {
    const d = this.drag; this.drag = null;
    if (d?.img) { d.img.classList.remove('dragging'); d.img.style.removeProperty('--drag-x'); d.img.style.removeProperty('--drag-y'); }
    this.root.classList.remove('is-dragging');
  }
}
