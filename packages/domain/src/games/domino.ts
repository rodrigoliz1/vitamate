import { seeded, shuffled, type Engine, type GameEnd, type Skill } from './core.js';

/** Dominó doble seis, de 2 a 5 personas. Sin ficha que poner se roba; sin fichas que robar se pasa. */
export type Tile = [number, number];
export interface DominoState {
  hands: Tile[][]; pile: Tile[]; /** Fichas puestas, ya volteadas: el lado derecho de una toca el izquierdo de la siguiente. */ line: Tile[];
  /** Lugar que ocupó la primera ficha dentro de la línea: desde ahí se dibuja hacia los dos lados. */ root: number;
  turn: number; passes: number; scores: number[]; goal: number; seed: number; round: number; starter: number; last: DominoLast | null; sizes: number[]; stock: number;
  /** Cierre de la mano anterior, para enseñarlo antes de repartir de nuevo. */ closed: { winner: number; points: number; hands: Tile[][]; blocked: boolean; line: Tile[] } | null; over?: GameEnd;
  /** Números que cada quien no tenía al robar o pasar. */ lacks: number[][];
}
export type DominoMove = { type: 'tile'; tile: Tile; side: 'left' | 'right' } | { type: 'draw' } | { type: 'pass' };
export type DominoLast = { seat: number } & DominoMove;
export const pips = (tiles: Tile[]): number => tiles.reduce((sum, [a, b]) => sum + Math.max(0, a) + Math.max(0, b), 0);
const ALL: Tile[] = Array.from({ length: 7 }, (_, a) => Array.from({ length: a + 1 }, (_unused, b) => [b, a] as Tile)).flat();
const same = (one: Tile, other: Tile) => (one[0] === other[0] && one[1] === other[1]) || (one[0] === other[1] && one[1] === other[0]);
const each = (seats: number) => seats === 5 ? 5 : seats === 4 ? 6 : 7;

function deal(seats: number, seed: number, scores: number[], goal: number, round: number, starter: number | null): DominoState {
  const tiles = shuffled(ALL, seeded(seed + round * 7919));
  const size = each(seats);
  const hands = Array.from({ length: seats }, (_, seat) => tiles.slice(seat * size, (seat + 1) * size));
  // La primera mano la abre quien tenga la mula más alta; si no hay, la ficha más pesada.
  const weight = ([a, b]: Tile) => (a === b ? 100 : 0) + a + b;
  const first = starter ?? hands.map((hand, seat) => ({ seat, value: Math.max(...hand.map(weight)) })).sort((a, b) => b.value - a.value)[0].seat;
  const pile = tiles.slice(seats * size);
  return { hands, pile, line: [], root: 0, turn: first, passes: 0, scores, goal, seed, round, starter: first, last: null, sizes: hands.map(({ length }) => length), stock: pile.length, closed: null, lacks: hands.map(() => []) };
}
export const ends = ({ line }: Pick<DominoState, 'line'>): [number, number] | null => line.length ? [line[0][0], line[line.length - 1][1]] : null;

function options(state: DominoState): DominoMove[] {
  if (state.over) return [];
  const hand = state.hands[state.turn];
  const open = ends(state);
  if (!open) return hand.map((tile) => ({ type: 'tile', tile, side: 'right' }));
  const out: DominoMove[] = hand.flatMap((tile) => [
    ...(tile.includes(open[0]) ? [{ type: 'tile' as const, tile, side: 'left' as const }] : []),
    ...(tile.includes(open[1]) && open[0] !== open[1] ? [{ type: 'tile' as const, tile, side: 'right' as const }] : []),
  ]);
  return out.length ? out : [state.stock ? { type: 'draw' } : { type: 'pass' }];
}
function close(state: DominoState, winner: number, blocked: boolean): DominoState {
  const points = state.hands.reduce((sum, hand, seat) => seat === winner ? sum : sum + pips(hand), 0) - (blocked ? pips(state.hands[winner]) : 0);
  const scores = state.scores.map((score, seat) => seat === winner ? score + Math.max(0, points) : score);
  const closed = { winner, points: Math.max(0, points), hands: state.hands, blocked, line: state.line };
  if (scores[winner] >= state.goal) return { ...state, scores, closed, over: { winners: [winner], reason: state.goal ? 'score' : blocked ? 'blocked' : 'empty', scores } };
  return { ...deal(state.hands.length, state.seed, scores, state.goal, state.round + 1, winner), closed };
}

export const domino: Engine<DominoState, DominoMove> = {
  start: (seats, seed, goal = 0) => deal(seats, seed, Array(seats).fill(0) as number[], goal, 0, null),
  turn: (state) => state.over ? -1 : state.turn,
  moves: options,
  play(state, seat, move) {
    if (state.over || seat !== state.turn) return null;
    const found = options(state).find((item) => item.type === move.type && (item.type !== 'tile' || (move.type === 'tile' && same(item.tile, move.tile) && (item.side === move.side || !state.line.length || ends(state)![0] === ends(state)![1]))));
    if (!found) return null;
    const next = (state.turn + 1) % state.hands.length;
    const open = ends(state);
    const lacks = found.type === 'tile' || !open ? state.lacks : state.lacks.map((list, index) => index === seat ? [...new Set([...list, ...open])] : list);
    if (found.type === 'draw') {
      const [tile, ...pile] = state.pile;
      const hands = state.hands.map((hand, index) => index === seat ? [...hand, tile] : hand);
      // La ficha robada puede ser de un número que antes no tenía.
      return { ...state, hands, pile, stock: pile.length, sizes: hands.map(({ length }) => length), last: { seat, type: 'draw' }, lacks, closed: null };
    }
    if (found.type === 'pass') {
      const passed: DominoState = { ...state, turn: next, passes: state.passes + 1, last: { seat, type: 'pass' }, lacks, closed: null };
      if (passed.passes < state.hands.length) return passed;
      // Cerrado: gana quien se quedó con menos puntos; si empatan, quien cerró o el siguiente en turno.
      const order = state.hands.map((hand, index) => ({ index, value: pips(hand), place: (index - state.turn + state.hands.length) % state.hands.length })).sort((a, b) => a.value - b.value || a.place - b.place);
      return close(passed, order[0].index, true);
    }
    const { tile } = found;
    const side = move.type === 'tile' ? move.side : found.side;
    let { line, root } = state;
    if (!open) { line = [tile]; root = 0; } else if (side === 'left') { line = [tile[1] === open[0] ? tile : [tile[1], tile[0]], ...line]; root += 1; } else line = [...line, tile[0] === open[1] ? tile : [tile[1], tile[0]]];
    const hands = state.hands.map((hand, index) => index === seat ? hand.filter((item) => !same(item, tile)) : hand);
    const played: DominoState = { ...state, line, root, hands, sizes: hands.map(({ length }) => length), turn: next, passes: 0, last: { seat, type: 'tile', tile, side }, lacks, closed: null };
    return hands[seat].length ? played : close(played, seat, false);
  },
  end: (state) => state.over ?? null,
  view(state, seat) {
    if (state.over) return { ...state, seed: 0 };
    return { ...state, seed: 0, pile: [], hands: state.hands.map((hand, index) => index === seat ? hand : hand.map(() => [-1, -1] as Tile)) };
  },
  bot(state, level: Skill, random) {
    const moves = options(state);
    if (moves[0].type !== 'tile' || moves.length === 1) return moves[0];
    const hand = state.hands[state.turn];
    const open = ends(state);
    if (level === 1 && random() < .6) return moves[Math.floor(random() * moves.length)];
    const seats = state.hands.length;
    return moves.map((move) => {
      if (move.type !== 'tile') return { move, value: 0 };
      const [a, b] = move.tile;
      // Primero lo pesado y las mulas; después, conservar variedad y cerrar números a quien ya mostró que no los tiene.
      let value = (a + b) * .5 + (a === b ? 4 : 0) + random() * .4;
      const left = hand.filter((tile) => !same(tile, move.tile));
      const now: [number, number] = !open ? [a, b] : move.side === 'left' ? [a === open[0] ? b : a, open[1]] : [open[0], a === open[1] ? b : a];
      value += left.filter((tile) => tile.includes(now[0]) || tile.includes(now[1])).length * 1.6;
      if (level === 3) for (let step = 1; step < seats; step += 1) { const other = (state.turn + step) % seats; const blocked = now.filter((number) => state.lacks[other].includes(number)).length; value += blocked * (step === 1 ? 3 : 1) * (state.sizes[other] <= 2 ? 2 : 1); }
      return { move, value };
    }).sort((x, y) => y.value - x.value)[0].move;
  },
};
