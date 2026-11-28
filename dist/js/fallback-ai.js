// Emergency fallback used ONLY if the Stockfish worker cannot start or crashes repeatedly.
// The UI clearly tells the player when this mode is active. It is a small alpha-beta search
// with material + piece-square evaluation; it guarantees a legal reply so the game never stalls.
import { Chess } from '../vendor/chess.js';

const V = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};

function evaluate(chess) {
  let s = 0;
  const b = chess.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r][f]; if (!p) continue;
    const idx = p.color === 'w' ? r * 8 + f : (7 - r) * 8 + f;
    const v = V[p.type] + PST[p.type][idx];
    s += p.color === 'w' ? v : -v;
  }
  return chess.turn() === 'w' ? s : -s;
}

function order(moves) {
  return moves.sort((a, b) => ((b.captured ? V[b.captured] * 10 - V[b.piece] : 0) + (b.promotion ? 800 : 0)) - ((a.captured ? V[a.captured] * 10 - V[a.piece] : 0) + (a.promotion ? 800 : 0)));
}

function negamax(chess, depth, alpha, beta, deadline) {
  if (chess.isCheckmate()) return -100000 - depth;
  if (chess.isDraw()) return 0;
  if (depth === 0 || performance.now() > deadline) return evaluate(chess);
  let best = -Infinity;
  for (const m of order(chess.moves({ verbose: true }))) {
    chess.move(m);
    const sc = -negamax(chess, depth - 1, -beta, -alpha, deadline);
    chess.undo();
    if (sc > best) best = sc;
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  return best;
}

export function fallbackSearch(chessIn, ms = 2500) {
  const chess = new Chess(chessIn.fen());
  const moves = order(chess.moves({ verbose: true }));
  if (!moves.length) return null;
  const deadline = performance.now() + ms;
  let bestMove = moves[0];
  for (let depth = 1; depth <= 4; depth++) {
    let alpha = -Infinity, bestThis = null, bestSc = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const sc = -negamax(chess, depth - 1, -Infinity, -alpha, deadline);
      chess.undo();
      if (sc > bestSc) { bestSc = sc; bestThis = m; }
      if (sc > alpha) alpha = sc;
      if (performance.now() > deadline) break;
    }
    if (performance.now() > deadline && depth > 1) break;
    if (bestThis) bestMove = bestThis;
  }
  return bestMove.from + bestMove.to + (bestMove.promotion || '');
}
