import type { Engine, GameEnd, Skill } from './core.js';

/** Damas chinas: tablero de estrella de 121 huecos, dos personas y diez canicas cada una. */
export interface StarsState { spots: number[]; first: boolean; last: StarsMove | null; count: number; over?: GameEnd }
export interface StarsMove { path: number[] }
export interface Hole { x: number; y: number; row: number }

// Diecisiete filas; `x` va de medio en medio para que cada fila quede centrada.
const ROWS = [1, 2, 3, 4, 13, 12, 11, 10, 9, 10, 11, 12, 13, 4, 3, 2, 1];
export const HOLES: Hole[] = ROWS.flatMap((size, row) => Array.from({ length: size }, (_, index) => ({ row, x: index * 2 - (size - 1), y: row })));
const byPlace = new Map(HOLES.map(({ x, y }, index) => [`${x},${y}`, index]));
const SIDES = [[2, 0], [-2, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const near = HOLES.map(({ x, y }) => SIDES.map(([dx, dy]) => [byPlace.get(`${x + dx},${y + dy}`) ?? -1, byPlace.get(`${x + dx * 2},${y + dy * 2}`) ?? -1]));
/** El lugar 0 sale de abajo y va hacia arriba. */
export const CAMPS = [HOLES.flatMap(({ row }, index) => row > 12 ? [index] : []), HOLES.flatMap(({ row }, index) => row < 4 ? [index] : [])];
const LIMIT = 400;
const HOME_AFTER = 60;

function movesOf(spots: number[], seat: number): StarsMove[] {
  const out: StarsMove[] = [];
  for (let from = 0; from < spots.length; from += 1) {
    if (spots[from] !== seat) continue;
    const goal = CAMPS[1 - seat];
    // Una canica que ya llegó puede acomodarse, pero no salir.
    const stays = goal.includes(from);
    const add = (path: number[]) => { if (!stays || goal.includes(path[path.length - 1])) out.push({ path }); };
    for (const [next] of near[from]) if (next >= 0 && spots[next] < 0) add([from, next]);
    const seen = new Set([from]);
    const line = [[from]];
    while (line.length) {
      const path = line.shift()!;
      for (const [over, land] of near[path[path.length - 1]]) if (over >= 0 && over !== from && land >= 0 && spots[over] >= 0 && spots[land] < 0 && !seen.has(land)) { seen.add(land); const next = [...path, land]; add(next); line.push(next); }
    }
  }
  return out;
}
const rowsTo = (seat: number, hole: number) => seat === 0 ? HOLES[hole].row : 16 - HOLES[hole].row;
/** Cuánto le falta a cada quien; menos es mejor. */
export function distance(spots: number[], seat: number): number {
  let total = 0;
  spots.forEach((owner, hole) => { if (owner === seat) total += rowsTo(seat, hole); });
  return total;
}
const moved = (spots: number[], { path }: StarsMove) => { const next = spots.slice(); next[path[path.length - 1]] = next[path[0]]; next[path[0]] = -1; return next; };
/** Avanzar, no dejar canicas atrás y llegar a los huecos que faltan de la meta. */
function score(spots: number[], seat: number): number {
  const goal = CAMPS[1 - seat];
  const free = goal.filter((hole) => spots[hole] !== seat);
  // Primero se llena el fondo: así nadie tapa la entrada.
  const deep = free.length ? free.reduce((best, hole) => rowsTo(seat, hole) < rowsTo(seat, best) ? hole : best, free[0]) : goal[0];
  let total = 0;
  spots.forEach((owner, hole) => {
    if (owner !== seat || goal.includes(hole)) return;
    const [here, there] = [HOLES[hole], HOLES[deep]];
    const down = Math.abs(here.row - there.row);
    // Pasos reales en una cuadrícula triangular.
    const steps = down + Math.max(0, (Math.abs(here.x - there.x) - down) / 2);
    total += steps * 1.5 + steps * steps * .06 + 2;
  });
  return -total - goal.reduce((sum, hole) => sum + (spots[hole] === seat ? rowsTo(seat, hole) * .3 : 0), 0);
}

export const stars: Engine<StarsState, StarsMove> = {
  start: () => { const spots = HOLES.map(() => -1); CAMPS.forEach((camp, seat) => camp.forEach((hole) => { spots[hole] = seat; })); return { spots, first: true, last: null, count: 0 }; },
  turn: (state) => state.over ? -1 : state.first ? 0 : 1,
  moves: (state) => state.over ? [] : movesOf(state.spots, state.first ? 0 : 1),
  play(state, seat, { path }) {
    if (state.over || seat !== (state.first ? 0 : 1) || !Array.isArray(path)) return null;
    // Vale cualquier ruta que llegue al mismo hueco: se guarda la más corta.
    const move = movesOf(state.spots, seat).find((item) => item.path[0] === path[0] && item.path[item.path.length - 1] === path[path.length - 1]);
    if (!move) return null;
    const spots = moved(state.spots, move);
    const count = state.count + 1;
    const next: StarsState = { spots, first: !state.first, last: move, count };
    const goal = CAMPS[1 - seat];
    const mine = goal.filter((hole) => spots[hole] === seat).length;
    // Si alguien deja canicas estorbando en su salida, no bloquea la victoria.
    if (goal.every((hole) => spots[hole] >= 0) && (mine === goal.length || (count > HOME_AFTER && mine > 0))) next.over = { winners: [seat], reason: 'home' };
    else if (!movesOf(spots, 1 - seat).length) next.over = { winners: [seat], reason: 'blocked' };
    else if (count >= LIMIT) { const [a, b] = [distance(spots, 0), distance(spots, 1)]; next.over = { winners: Math.abs(a - b) < .5 ? [] : [a < b ? 0 : 1], reason: 'limit' }; }
    return next;
  },
  end: (state) => state.over ?? null,
  view: (state) => state,
  bot(state, level, random) {
    const seat = state.first ? 0 : 1;
    const noise = ({ 1: 9, 2: 2.5, 3: .02 } as Record<Skill, number>)[level];
    const scored = movesOf(state.spots, seat).map((move) => { const spots = moved(state.spots, move); return { move, spots, value: score(spots, seat) + (random() - .5) * noise }; }).sort((a, b) => b.value - a.value);
    if (level < 3) return scored[0].move;
    // En difícil busca la jugada que prepara el mejor salto siguiente, contando lo que la otra persona haría en medio.
    return scored.slice(0, 16).map(({ move, spots, value }) => {
      const goal = CAMPS[1 - seat];
      if (goal.every((hole) => spots[hole] === seat)) return { move, value: 1_000 };
      let answer = spots;
      let top = -Infinity;
      for (const reply of movesOf(spots, 1 - seat)) { const next = moved(spots, reply); const worth = score(next, 1 - seat); if (worth > top) { top = worth; answer = next; } }
      let follow = -Infinity;
      for (const reply of movesOf(answer, seat)) follow = Math.max(follow, score(moved(answer, reply), seat));
      return { move, value: value * .4 + follow - top * .15 };
    }).sort((a, b) => b.value - a.value)[0].move;
  },
};
