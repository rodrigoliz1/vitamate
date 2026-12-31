import type { Engine, GameEnd, Skill } from './core.js';

/** Ajedrez completo. Casillas de 0 (a8) a 63 (h1); mayúsculas para blancas, «.» vacía. */
export interface ChessState { board: string; white: boolean; castle: string; passant: number; quiet: number; seen: string[]; last: ChessMove | null; count: number; over?: GameEnd }
export interface ChessMove { from: number; to: number; promote?: 'q' | 'r' | 'b' | 'n' }
const START = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR';
const isWhite = (piece: string) => piece >= 'A' && piece <= 'Z';
const mineIs = (piece: string, white: boolean) => piece !== '.' && isWhite(piece) === white;
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const AROUND = [...DIAGONAL, ...STRAIGHT];
const reach = (from: number, dx: number, dy: number, far = 7) => { const out: number[] = []; let x = from % 8 + dx; let y = (from >> 3) + dy; for (let step = 0; step < far && x >= 0 && x < 8 && y >= 0 && y < 8; step += 1) { out.push(y * 8 + x); x += dx; y += dy; } return out; };
// Se calculan una vez: el bot los consulta cientos de miles de veces.
const RAYS = { d: Array.from({ length: 64 }, (_, from) => DIAGONAL.map(([dx, dy]) => reach(from, dx, dy))), s: Array.from({ length: 64 }, (_, from) => STRAIGHT.map(([dx, dy]) => reach(from, dx, dy))) };
const HOPS = Array.from({ length: 64 }, (_, from) => KNIGHT.flatMap(([dx, dy]) => reach(from, dx, dy, 1)));
const STEPS = Array.from({ length: 64 }, (_, from) => AROUND.flatMap(([dx, dy]) => reach(from, dx, dy, 1)));

interface Position { board: string[]; white: boolean; castle: string; passant: number }

function attacked(board: string[], square: number, byWhite: boolean): boolean {
  const is = (index: number, piece: string) => board[index] === (byWhite ? piece.toUpperCase() : piece);
  for (const hop of HOPS[square]) if (is(hop, 'n')) return true;
  for (const step of STEPS[square]) if (is(step, 'k')) return true;
  const x = square % 8;
  const row = square + (byWhite ? 8 : -8);
  if (row >= 0 && row < 64 && ((x > 0 && is(row - 1, 'p')) || (x < 7 && is(row + 1, 'p')))) return true;
  for (const [rays, piece] of [[RAYS.d, 'b'], [RAYS.s, 'r']] as const) for (const ray of rays[square]) for (const index of ray) { if (board[index] === '.') continue; if (is(index, piece) || is(index, 'q')) return true; break; }
  return false;
}
const kingOf = (board: string[], white: boolean) => board.indexOf(white ? 'K' : 'k');

/** Jugadas sin revisar todavía si dejan al rey en jaque. */
function rough({ board, white, castle, passant }: Position, capturesOnly = false): ChessMove[] {
  const out: ChessMove[] = [];
  const push = (from: number, to: number) => { if (board[to] !== '.' ? !mineIs(board[to], white) : !capturesOnly) out.push({ from, to }); };
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (piece === '.' || isWhite(piece) !== white) continue;
    const kind = piece.toLowerCase();
    if (kind === 'p') {
      const step = white ? -8 : 8;
      const last = white ? from < 16 : from >= 48;
      const add = (to: number) => { if (last) for (const promote of ['q', 'n', 'r', 'b'] as const) out.push({ from, to, promote }); else out.push({ from, to }); };
      if (board[from + step] === '.' && (!capturesOnly || last)) { add(from + step); if (!capturesOnly && (white ? from >= 48 : from < 16) && board[from + step * 2] === '.') out.push({ from, to: from + step * 2 }); }
      for (const side of [-1, 1]) { const x = from % 8 + side; if (x < 0 || x > 7) continue; const to = from + step + side; if ((board[to] !== '.' && !mineIs(board[to], white)) || to === passant) add(to); }
    } else if (kind === 'n') for (const to of HOPS[from]) push(from, to);
    else if (kind === 'k') {
      for (const to of STEPS[from]) push(from, to);
      if (!capturesOnly) for (const [flag, squares, rook, through] of white ? [['K', [61, 62], 63, 61], ['Q', [57, 58, 59], 56, 59]] as const : [['k', [5, 6], 7, 5], ['q', [1, 2, 3], 0, 3]] as const) {
        if (castle.includes(flag) && board[rook] === (white ? 'R' : 'r') && squares.every((index) => board[index] === '.') && !attacked(board, from, !white) && !attacked(board, through, !white)) out.push({ from, to: flag.toLowerCase() === 'k' ? from + 2 : from - 2 });
      }
    } else for (const rays of kind === 'b' ? [RAYS.d] : kind === 'r' ? [RAYS.s] : [RAYS.d, RAYS.s]) for (const ray of rays[from]) for (const to of ray) { push(from, to); if (board[to] !== '.') break; }
  }
  return out;
}
function apply(position: Position, { from, to, promote }: ChessMove): Position {
  const board = position.board.slice();
  const piece = board[from];
  const kind = piece.toLowerCase();
  board[from] = '.';
  board[to] = promote && kind === 'p' ? position.white ? promote.toUpperCase() : promote : piece;
  if (kind === 'p' && to === position.passant) board[to + (position.white ? 8 : -8)] = '.';
  if (kind === 'k' && Math.abs(to - from) === 2) { const rook = to > from ? to + 1 : to - 2; board[to > from ? to - 1 : to + 1] = board[rook]; board[rook] = '.'; }
  let { castle } = position;
  if (castle !== '') for (const index of [from, to]) castle = castle.replace(index === 60 ? /[KQ]/g : index === 4 ? /[kq]/g : index === 63 ? 'K' : index === 56 ? 'Q' : index === 7 ? 'k' : index === 0 ? 'q' : /$^/, '');
  return { board, white: !position.white, castle, passant: kind === 'p' && Math.abs(to - from) === 16 ? (from + to) / 2 : -1 };
}
const legal = (position: Position, capturesOnly = false) => rough(position, capturesOnly).filter((move) => { const next = apply(position, move); return !attacked(next.board, kingOf(next.board, position.white), !position.white); });
const positionOf = (state: ChessState): Position => ({ board: [...state.board], white: state.white, castle: state.castle, passant: state.passant });

/** Sin piezas para dar mate: reyes solos, o con un solo caballo o alfil, o alfiles del mismo color. */
function tooFew(board: string): boolean {
  const rest = [...board].flatMap((piece, index) => piece === '.' || piece.toLowerCase() === 'k' ? [] : [{ kind: piece.toLowerCase(), tone: (index % 8 + (index >> 3)) % 2 }]);
  return rest.length === 0 || (rest.length === 1 && 'nb'.includes(rest[0].kind)) || (rest.every(({ kind }) => kind === 'b') && new Set(rest.map(({ tone }) => tone)).size === 1);
}
export const inCheck = (state: ChessState): boolean => { const board = [...state.board]; return attacked(board, kingOf(board, state.white), !state.white); };
const keyOf = ({ board, white, castle, passant }: Position): string => {
  // Sólo cuenta la captura al paso si alguien puede hacerla.
  const useful = passant >= 0 && legal({ board, white, castle, passant }).some((move) => move.to === passant && board[move.from].toLowerCase() === 'p');
  return `${board.join('')}${white ? 'w' : 'b'}${castle}${useful ? passant : ''}`;
};

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const TABLES: Record<string, number[]> = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};
function worth({ board, white }: Position): number {
  let total = 0;
  let heavy = 0;
  for (let index = 0; index < 64; index += 1) { const kind = board[index].toLowerCase(); if (kind !== '.' && kind !== 'p' && kind !== 'k') heavy += VALUE[kind]; }
  for (let index = 0; index < 64; index += 1) {
    const piece = board[index];
    if (piece === '.') continue;
    const kind = piece.toLowerCase();
    const own = isWhite(piece);
    const place = own ? index : index ^ 56;
    // Con pocas piezas, el rey sale al centro en vez de esconderse.
    const table = kind === 'k' && heavy < 2_600 ? 30 - 10 * (Math.abs(index % 8 - 3.5) + Math.abs((index >> 3) - 3.5)) : TABLES[kind][place];
    total += (own ? 1 : -1) * (VALUE[kind] + table);
  }
  return white ? total : -total;
}
const order = (position: Position, moves: ChessMove[]) => { const score = ({ from, to, promote }: ChessMove) => (position.board[to] === '.' ? 0 : 10 * VALUE[position.board[to].toLowerCase()] - VALUE[position.board[from].toLowerCase()] + 1_000) + (promote === 'q' ? 9_000 : 0); return moves.map((move) => ({ move, value: score(move) })).sort((a, b) => b.value - a.value).map(({ move }) => move); };
class OutOfTime extends Error {}
function search(position: Position, depth: number, alpha: number, beta: number, ply: number, until: number): number {
  if (Date.now() > until) throw new OutOfTime();
  const king = kingOf(position.board, position.white);
  const check = attacked(position.board, king, !position.white);
  if (depth <= 0 && !check) {
    const still = worth(position);
    if (still >= beta || ply > 14) return still;
    let best = Math.max(alpha, still);
    for (const move of order(position, rough(position, true))) { const next = apply(position, move); if (attacked(next.board, kingOf(next.board, position.white), !position.white)) continue; const value = -search(next, 0, -beta, -best, ply + 1, until); if (value >= beta) return value; if (value > best) best = value; }
    return best;
  }
  let best = -100_000;
  let any = false;
  for (const move of order(position, rough(position))) {
    const next = apply(position, move);
    if (attacked(next.board, kingOf(next.board, position.white), !position.white)) continue;
    any = true;
    const value = -search(next, depth - 1, -beta, -Math.max(alpha, best), ply + 1, until);
    if (value > best) best = value;
    if (best >= beta) break;
  }
  return any ? best : check ? -90_000 + ply : 0;
}

/** Tiempo para pensar y jugadas por adelantado. En fácil, además, se equivoca a propósito. */
const THINK: Record<Skill, { depth: number; ms: number; noise: number }> = { 1: { depth: 1, ms: 150, noise: 130 }, 2: { depth: 2, ms: 500, noise: 28 }, 3: { depth: 6, ms: 1_400, noise: 0 } };

export const chess: Engine<ChessState, ChessMove> = {
  start: () => ({ board: START, white: true, castle: 'KQkq', passant: -1, quiet: 0, seen: [`${START}wKQkq`], last: null, count: 0 }),
  turn: (state) => state.over ? -1 : state.white ? 0 : 1,
  moves: (state) => state.over ? [] : legal(positionOf(state)),
  play(state, seat, { from, to, promote }) {
    if (state.over || seat !== (state.white ? 0 : 1)) return null;
    const position = positionOf(state);
    const move = legal(position).find((item) => item.from === from && item.to === to && item.promote === (item.promote ? promote ?? 'q' : undefined));
    if (!move) return null;
    const next = apply(position, move);
    const quiet = position.board[from].toLowerCase() === 'p' || position.board[to] !== '.' ? 0 : state.quiet + 1;
    const key = keyOf(next);
    const board = next.board.join('');
    const seen = quiet ? [...state.seen, key] : [key];
    const result: ChessState = { board, white: next.white, castle: next.castle, passant: next.passant, quiet, seen, last: move, count: state.count + 1 };
    if (!legal(next).length) result.over = attacked(next.board, kingOf(next.board, next.white), !next.white) ? { winners: [seat], reason: 'mate' } : { winners: [], reason: 'stalemate' };
    else if (tooFew(board)) result.over = { winners: [], reason: 'material' };
    else if (quiet >= 100) result.over = { winners: [], reason: 'fifty' };
    else if (seen.filter((item) => item === key).length >= 3) result.over = { winners: [], reason: 'repetition' };
    return result;
  },
  end: (state) => state.over ?? null,
  view: (state) => state,
  bot(state, level, random) {
    const position = positionOf(state);
    const { depth, ms, noise } = THINK[level];
    let moves = order(position, legal(position));
    if (moves.length === 1) return moves[0];
    const until = Date.now() + ms;
    let best = moves[0];
    for (let deep = 1; deep <= depth; deep += 1) {
      try {
        const scored: Array<{ move: ChessMove; value: number }> = [];
        let top = -100_000;
        for (const move of moves) {
          const next = apply(position, move);
          // Con errores a propósito hace falta el valor exacto de cada jugada.
          let value = -search(next, deep - 1, -100_000, noise ? 100_000 : -top, 1, until);
          if (state.seen.includes(keyOf(next)) && value > 60) value -= 60;
          scored.push({ move, value: value + (noise ? (random() - .5) * 2 * noise : random()) });
          top = Math.max(top, value);
        }
        scored.sort((a, b) => b.value - a.value);
        moves = scored.map(({ move }) => move);
        [best] = moves;
        if (Math.abs(scored[0].value) > 80_000) break;
      } catch (error) { if (error instanceof OutOfTime) break; throw error; }
    }
    return best;
  },
};

/** Piezas que ya salieron del tablero, para enseñarlas junto a quien las capturó. */
export function captured(state: ChessState): { white: string[]; black: string[] } {
  const full: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };
  const missing = (white: boolean) => Object.entries(full).flatMap(([kind, count]) => { const piece = white ? kind.toUpperCase() : kind; return Array.from({ length: Math.max(0, count - [...state.board].filter((item) => item === piece).length) }, () => piece); });
  return { white: missing(true), black: missing(false) };
}
