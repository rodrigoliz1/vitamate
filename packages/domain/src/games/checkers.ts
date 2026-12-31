import type { Engine, GameEnd, Skill } from './core.js';

/** Damas en tablero de 8×8: comer es obligatorio, la ficha avanza y come hacia adelante, y la dama corre toda la diagonal. */
export interface CheckersState { board: string; first: boolean; quiet: number; last: CheckersMove | null; count: number; over?: GameEnd }
/** `path`: casillas que pisa, empezando por donde sale. */
export interface CheckersMove { path: number[]; took: number[] }
const START = Array.from({ length: 64 }, (_, index) => ((index >> 3) + index) % 2 === 0 ? '.' : index < 24 ? 'b' : index >= 40 ? 'a' : '.').join('');
const owner = (piece: string) => piece === '.' ? null : piece.toLowerCase() === 'a';
const at = (x: number, y: number) => x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x;

function jumps(board: string[], from: number, piece: string, taken: number[], path: number[], out: CheckersMove[]): void {
  const mine = owner(piece);
  const crowned = piece === piece.toUpperCase();
  const x = from % 8;
  const y = from >> 3;
  let any = false;
  for (const dy of crowned ? [-1, 1] : [mine ? -1 : 1]) for (const dx of [-1, 1]) {
    let far = 1;
    while (crowned && at(x + dx * far, y + dy * far) >= 0 && board[at(x + dx * far, y + dy * far)] === '.') far += 1;
    const prey = at(x + dx * far, y + dy * far);
    if (prey < 0 || board[prey] === '.' || owner(board[prey]) === mine || taken.includes(prey)) continue;
    for (let land = far + 1; ; land += 1) {
      const to = at(x + dx * land, y + dy * land);
      if (to < 0 || board[to] !== '.') break;
      any = true;
      jumps(board, to, piece, [...taken, prey], [...path, to], out);
      if (!crowned) break;
    }
  }
  if (!any && taken.length) out.push({ path, took: taken });
}
function all(board: string[], first: boolean): CheckersMove[] {
  const captures: CheckersMove[] = [];
  const quiet: CheckersMove[] = [];
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (owner(piece) !== first) continue;
    // La pieza que salta deja libre su casilla: una dama puede volver a pasar por ahí.
    board[from] = '.';
    jumps(board, from, piece, [], [from], captures);
    board[from] = piece;
    if (captures.length) continue;
    const crowned = piece === piece.toUpperCase();
    for (const dy of crowned ? [-1, 1] : [first ? -1 : 1]) for (const dx of [-1, 1]) for (let far = 1; far < (crowned ? 8 : 2); far += 1) { const to = at(from % 8 + dx * far, (from >> 3) + dy * far); if (to < 0 || board[to] !== '.') break; quiet.push({ path: [from, to], took: [] }); }
  }
  return captures.length ? captures : quiet;
}
function apply(board: string[], { path, took }: CheckersMove): string[] {
  const next = board.slice();
  const to = path[path.length - 1];
  let piece = next[path[0]];
  next[path[0]] = '.';
  for (const index of took) next[index] = '.';
  if (piece === 'a' && to < 8) piece = 'A';
  if (piece === 'b' && to >= 56) piece = 'B';
  next[to] = piece;
  return next;
}
function worth(board: string[], first: boolean): number {
  let total = 0;
  for (let index = 0; index < 64; index += 1) {
    const piece = board[index];
    if (piece === '.') continue;
    const mine = owner(piece)!;
    const row = index >> 3;
    const value = piece === piece.toUpperCase() ? 310 : 100 + (mine ? 7 - row : row) * 4 + (row === (mine ? 7 : 0) ? 10 : 0);
    total += (mine ? 1 : -1) * (value + (index % 8 > 1 && index % 8 < 6 ? 3 : 0));
  }
  return first ? total : -total;
}
class OutOfTime extends Error {}
function search(board: string[], first: boolean, depth: number, alpha: number, beta: number, ply: number, until: number): number {
  if (Date.now() > until) throw new OutOfTime();
  const moves = all(board, first);
  if (!moves.length) return -90_000 + ply;
  if (depth <= 0 && (!moves[0].took.length || ply > 24)) return worth(board, first);
  let best = -100_000;
  for (const move of moves) { best = Math.max(best, -search(apply(board, move), !first, depth - 1, -beta, -Math.max(alpha, best), ply + 1, until)); if (best >= beta) break; }
  return best;
}
const THINK: Record<Skill, { depth: number; ms: number; noise: number }> = { 1: { depth: 1, ms: 120, noise: 70 }, 2: { depth: 4, ms: 400, noise: 14 }, 3: { depth: 14, ms: 1_000, noise: 0 } };

export const checkers: Engine<CheckersState, CheckersMove> = {
  start: () => ({ board: START, first: true, quiet: 0, last: null, count: 0 }),
  turn: (state) => state.over ? -1 : state.first ? 0 : 1,
  moves: (state) => state.over ? [] : all([...state.board], state.first),
  play(state, seat, { path, took }) {
    if (state.over || seat !== (state.first ? 0 : 1) || !Array.isArray(path)) return null;
    const move = checkers.moves(state).find((item) => item.path.join() === path.join() && item.took.join() === (took ?? []).join());
    if (!move) return null;
    const before = [...state.board];
    const board = apply(before, move);
    const quiet = move.took.length || before[path[0]] === before[path[0]].toLowerCase() ? 0 : state.quiet + 1;
    const next: CheckersState = { board: board.join(''), first: !state.first, quiet, last: move, count: state.count + 1 };
    if (!all(board, !state.first).length) next.over = { winners: [seat], reason: board.some((piece) => owner(piece) === !state.first) ? 'blocked' : 'captured' };
    // Veinticinco jugadas por lado sólo con damas y sin comer: nadie avanza.
    else if (quiet >= 50) next.over = { winners: [], reason: 'fifty' };
    return next;
  },
  end: (state) => state.over ?? null,
  view: (state) => state,
  bot(state, level, random) {
    const board = [...state.board];
    let moves = all(board, state.first);
    if (moves.length === 1) return moves[0];
    const { depth, ms, noise } = THINK[level];
    const until = Date.now() + ms;
    let best = moves[Math.floor(random() * moves.length)];
    for (let deep = 1; deep <= depth; deep += 1) {
      try {
        let top = -100_000;
        const scored = moves.map((move) => { const value = -search(apply(board, move), !state.first, deep - 1, -100_000, noise ? 100_000 : -top + 1, 1, until); top = Math.max(top, value); return { move, value: value + (noise ? (random() - .5) * 2 * noise : random() * .5) }; }).sort((a, b) => b.value - a.value);
        moves = scored.map(({ move }) => move);
        [best] = moves;
        if (Math.abs(scored[0].value) > 80_000) break;
      } catch (error) { if (error instanceof OutOfTime) break; throw error; }
    }
    return best;
  },
};
