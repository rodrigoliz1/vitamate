import type { Engine, GameEnd, Skill } from './core.js';

/** Cuatro en línea: siete columnas por seis filas; la ficha cae hasta el hueco más bajo. */
export const LINE_COLS = 7;
export const LINE_ROWS = 6;
export interface LineState { board: string; first: boolean; last: number | null; count: number; /** Las casillas que ganaron. */ line?: number[]; over?: GameEnd }
export interface LineMove { col: number }
const SIZE = LINE_COLS * LINE_ROWS;
/** Todas las líneas de cuatro que caben en el tablero. */
const LINES: number[][] = [];
for (let row = 0; row < LINE_ROWS; row += 1) for (let col = 0; col < LINE_COLS; col += 1) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
  const endX = col + dx * 3;
  if (endX >= 0 && endX < LINE_COLS && row + dy * 3 < LINE_ROWS) LINES.push([0, 1, 2, 3].map((step) => (row + dy * step) * LINE_COLS + col + dx * step));
}
const THROUGH = Array.from({ length: SIZE }, (_, cell) => LINES.filter((line) => line.includes(cell)));
/** Del centro a las orillas: ahí pasan más líneas. */
const ORDER = [3, 2, 4, 1, 5, 0, 6];
const landing = (board: string[], col: number): number => { for (let cell = SIZE - LINE_COLS + col; cell >= 0; cell -= LINE_COLS) if (board[cell] === '.') return cell; return -1; };
const wonBy = (board: string[], cell: number): number[] | undefined => THROUGH[cell].find((line) => line.every((spot) => board[spot] === board[cell]));
const open = (board: string[]): number[] => ORDER.filter((col) => board[col] === '.');

function worth(board: string[], mine: string): number {
  let total = 0;
  for (const line of LINES) {
    let own = 0;
    let other = 0;
    for (const cell of line) if (board[cell] !== '.') { if (board[cell] === mine) own += 1; else other += 1; }
    if (own && !other) total += [0, 1, 6, 24][own];
    else if (other && !own) total -= [0, 1, 6, 24][other];
  }
  return total;
}
class OutOfTime extends Error {}
function search(board: string[], mine: string, depth: number, alpha: number, beta: number, ply: number, until: number): number {
  if (Date.now() > until) throw new OutOfTime();
  const cols = open(board);
  if (!cols.length) return 0;
  if (depth <= 0) return worth(board, mine);
  const other = mine === 'a' ? 'b' : 'a';
  let best = -100_000;
  for (const col of cols) {
    const cell = landing(board, col);
    board[cell] = mine;
    let value: number;
    try { value = wonBy(board, cell) ? 90_000 - ply : -search(board, other, depth - 1, -beta, -Math.max(alpha, best), ply + 1, until); } finally { board[cell] = '.'; }
    if (value > best) best = value;
    if (best >= beta) break;
  }
  return best;
}
const THINK: Record<Skill, { depth: number; ms: number; noise: number }> = { 1: { depth: 2, ms: 120, noise: 26 }, 2: { depth: 4, ms: 400, noise: 7 }, 3: { depth: 20, ms: 900, noise: 0 } };

export const line: Engine<LineState, LineMove> = {
  start: () => ({ board: '.'.repeat(SIZE), first: true, last: null, count: 0 }),
  turn: (state) => state.over ? -1 : state.first ? 0 : 1,
  moves: (state) => state.over ? [] : open([...state.board]).map((col) => ({ col })),
  play(state, seat, { col }) {
    if (state.over || seat !== (state.first ? 0 : 1) || !Number.isInteger(col) || col < 0 || col >= LINE_COLS) return null;
    const board = [...state.board];
    const cell = landing(board, col);
    if (cell < 0) return null;
    board[cell] = state.first ? 'a' : 'b';
    const next: LineState = { board: board.join(''), first: !state.first, last: cell, count: state.count + 1 };
    const won = wonBy(board, cell);
    if (won) { next.line = won; next.over = { winners: [seat], reason: 'line' }; } else if (next.count === SIZE) next.over = { winners: [], reason: 'full' };
    return next;
  },
  end: (state) => state.over ?? null,
  view: (state) => state,
  bot(state, level, random) {
    const board = [...state.board];
    const mine = state.first ? 'a' : 'b';
    let cols = open(board);
    const { depth, ms, noise } = THINK[level];
    const until = Date.now() + ms;
    let best = cols[0];
    for (let deep = 1; deep <= Math.min(depth, SIZE - state.count); deep += 1) {
      try {
        const scored = cols.map((col) => {
          const cell = landing(board, col);
          board[cell] = mine;
          let value: number;
          try { value = wonBy(board, cell) ? 90_000 : -search(board, mine === 'a' ? 'b' : 'a', deep - 1, -100_000, 100_000, 1, until); } finally { board[cell] = '.'; }
          // Ganar o evitar perder nunca queda al azar; lo demás, según el nivel.
          return { col, value: value + (Math.abs(value) > 80_000 ? 0 : noise ? (random() - .5) * 2 * noise : random() * .5) };
        }).sort((one, two) => two.value - one.value);
        cols = scored.map(({ col }) => col);
        [best] = cols;
        if (Math.abs(scored[0].value) > 80_000) break;
      } catch (error) { if (error instanceof OutOfTime) break; throw error; }
    }
    return { col: best };
  },
};
