import { seeded, shuffled, type Skill } from './core.js';
import { CLUES, type Clued } from './words.js';

export interface CrosswordEntry { number: number; row: number; column: number; across: boolean; word: string; clue: string }
export interface CrosswordPuzzle { width: number; height: number; /** Letra de cada casilla, o punto donde no hay. */ cells: string; entries: CrosswordEntry[] }
const PLAN: Record<Skill, { side: number; words: number; longest: number }> = { 1: { side: 9, words: 9, longest: 7 }, 2: { side: 11, words: 14, longest: 9 }, 3: { side: 13, words: 20, longest: 11 } };

interface Placed extends Clued { row: number; column: number; across: boolean }

/** Cruces que tendría una palabra ahí, o -1 si no cabe o toca a otra de lado. */
function crossings(grid: string[], side: number, word: string, row: number, column: number, across: boolean): number {
  const at = (r: number, c: number) => r < 0 || c < 0 || r >= side || c >= side ? '' : grid[r * side + c];
  const [dr, dc] = across ? [0, 1] : [1, 0];
  if (row < 0 || column < 0 || row + dr * (word.length - 1) >= side || column + dc * (word.length - 1) >= side) return -1;
  if (at(row - dr, column - dc) || at(row + dr * word.length, column + dc * word.length)) return -1;
  let count = 0;
  for (let index = 0; index < word.length; index += 1) {
    const [r, c] = [row + dr * index, column + dc * index];
    const now = at(r, c);
    if (now) { if (now !== word[index]) return -1; count += 1; } else if (at(r + dc, c + dr) || at(r - dc, c - dr)) return -1;
  }
  return count === word.length ? -1 : count;
}

function attempt(words: Clued[], side: number, wanted: number, random: () => number): Placed[] {
  const grid = Array<string>(side * side).fill('');
  const placed: Placed[] = [];
  const put = (item: Placed) => { [...item.word].forEach((letter, index) => { grid[(item.row + (item.across ? 0 : index)) * side + item.column + (item.across ? index : 0)] = letter; }); placed.push(item); };
  // Una palabra larga al centro sostiene a las demás.
  const first = words.find(({ word }) => word.length >= Math.min(side - 2, 7)) ?? words[0];
  put({ ...first, row: side >> 1, column: (side - first.word.length) >> 1, across: true });
  let rest = words.filter((item) => item !== first);
  for (let pass = 0; pass < 3 && placed.length < wanted; pass += 1) {
    const left: Clued[] = [];
    for (const item of rest) {
      if (placed.length >= wanted) break;
      let best: (Placed & { value: number }) | null = null;
      for (let row = 0; row < side; row += 1) for (let column = 0; column < side; column += 1) for (const across of [true, false]) {
        const count = crossings(grid, side, item.word, row, column, across);
        if (count < 1) continue;
        const middle = Math.abs(row - side / 2) + Math.abs(column - side / 2);
        const value = count * 10 - middle * .25 + random() * 2 + (placed.filter((other) => other.across === across).length < placed.length / 2 ? 2 : 0);
        if (!best || value > best.value) best = { ...item, row, column, across, value };
      }
      if (best) put({ word: best.word, clue: best.clue, row: best.row, column: best.column, across: best.across }); else left.push(item);
    }
    rest = left;
  }
  return placed;
}

/** Un crucigrama distinto por semilla, siempre el mismo para la misma. */
export function makeCrossword(seed: number, level: Skill, language: 'es' | 'en'): CrosswordPuzzle {
  const random = seeded(seed);
  const { side, words, longest } = PLAN[level];
  const bank = CLUES[language].filter(({ word }) => word.length >= 3 && word.length <= longest);
  let best: Placed[] = [];
  for (let turn = 0; turn < 12 && best.length < words; turn += 1) { const placed = attempt(shuffled(bank, random).slice(0, 90), side, words, random); if (placed.length > best.length) best = placed; }
  const top = Math.min(...best.map(({ row }) => row));
  const start = Math.min(...best.map(({ column }) => column));
  const height = Math.max(...best.map(({ row, across, word }) => row + (across ? 1 : word.length))) - top;
  const width = Math.max(...best.map(({ column, across, word }) => column + (across ? word.length : 1))) - start;
  const cells = Array<string>(width * height).fill('.');
  for (const { word, row, column, across } of best) [...word].forEach((letter, index) => { cells[(row - top + (across ? 0 : index)) * width + column - start + (across ? index : 0)] = letter; });
  // Se numeran como siempre: de izquierda a derecha y de arriba abajo.
  const heads = [...new Set(best.map(({ row, column }) => (row - top) * width + column - start))].sort((a, b) => a - b);
  const entries = best.map(({ word, clue, row, column, across }) => ({ number: heads.indexOf((row - top) * width + column - start) + 1, row: row - top, column: column - start, across, word, clue })).sort((a, b) => Number(b.across) - Number(a.across) || a.number - b.number);
  return { width, height, cells: cells.join(''), entries };
}
export const cellsOf = ({ row, column, across, word }: CrosswordEntry, width: number): number[] => Array.from(word, (_, index) => (row + (across ? 0 : index)) * width + column + (across ? index : 0));
