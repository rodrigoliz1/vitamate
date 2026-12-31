import { seeded, shuffled, type Skill } from './core.js';

export interface SudokuPuzzle { given: string; answer: string }
const GIVENS: Record<Skill, number> = { 1: 42, 2: 33, 3: 27 };
const boxOf = (cell: number) => Math.floor(cell / 27) * 3 + Math.floor(cell % 9 / 3);

/** Cuenta soluciones hasta `limit`. Empieza siempre por la casilla con menos opciones. */
function solve(cells: number[], limit: number, order?: number[]): { count: number; first: number[] | null } {
  const rows = Array<number>(9).fill(0); const columns = Array<number>(9).fill(0); const boxes = Array<number>(9).fill(0);
  cells.forEach((value, cell) => { if (value) { const bit = 1 << value; rows[Math.floor(cell / 9)] |= bit; columns[cell % 9] |= bit; boxes[boxOf(cell)] |= bit; } });
  const work = cells.slice();
  let count = 0;
  let first: number[] | null = null;
  const step = (): boolean => {
    let best = -1; let least = 10; let mask = 0;
    for (let cell = 0; cell < 81; cell += 1) {
      if (work[cell]) continue;
      const used = rows[Math.floor(cell / 9)] | columns[cell % 9] | boxes[boxOf(cell)];
      let free = 0;
      for (let value = 1; value <= 9; value += 1) if (!(used & 1 << value)) free += 1;
      if (free < least) { best = cell; least = free; mask = used; if (free < 2) break; }
    }
    if (best < 0) { count += 1; first ??= work.slice(); return count >= limit; }
    const row = Math.floor(best / 9); const column = best % 9; const box = boxOf(best);
    for (const value of order ?? [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      if (mask & 1 << value) continue;
      const bit = 1 << value;
      work[best] = value; rows[row] |= bit; columns[column] |= bit; boxes[box] |= bit;
      if (step()) return true;
      work[best] = 0; rows[row] &= ~bit; columns[column] &= ~bit; boxes[box] &= ~bit;
    }
    return false;
  };
  step();
  return { count, first };
}

/** Un sudoku con una sola solución, siempre el mismo para la misma semilla. */
export function makeSudoku(seed: number, level: Skill): SudokuPuzzle {
  const random = seeded(seed);
  // Un tablero resuelto se vuelve otro al cambiar números, filas, columnas y bandas.
  const digits = shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], random);
  const lines = () => shuffled([0, 1, 2], random).flatMap((band) => shuffled([0, 1, 2], random).map((line) => band * 3 + line));
  const [rows, columns] = [lines(), lines()];
  const flip = random() < .5;
  const answer = Array.from({ length: 81 }, (_, cell) => { const [r, c] = flip ? [cell % 9, Math.floor(cell / 9)] : [Math.floor(cell / 9), cell % 9]; const [row, column] = [rows[r], columns[c]]; return digits[(row * 3 + Math.floor(row / 3) + column) % 9]; });
  const given = answer.slice();
  let left = 81;
  // Se quitan de dos en dos, en espejo, mientras la solución siga siendo única.
  for (const cell of shuffled(Array.from({ length: 41 }, (_, index) => index), random)) {
    if (left <= GIVENS[level]) break;
    const twin = 80 - cell;
    const kept = [given[cell], given[twin]];
    given[cell] = 0; given[twin] = 0;
    if (solve(given, 2).count === 1) left -= cell === twin ? 1 : 2; else [given[cell], given[twin]] = kept;
  }
  return { given: given.join(''), answer: answer.join('') };
}
export const countSolutions = (cells: string, limit = 2): number => solve([...cells].map(Number), limit).count;
/** Casillas que ven a otra: su fila, su columna y su cuadro. */
export const sees = (one: number, other: number): boolean => one !== other && (Math.floor(one / 9) === Math.floor(other / 9) || one % 9 === other % 9 || boxOf(one) === boxOf(other));
