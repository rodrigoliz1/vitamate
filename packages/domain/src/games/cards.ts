import { seeded, shuffled, type Engine, type GameEnd, type Skill } from './core.js';

/** VitaCards: quedarse sin cartas antes que los demás. De 2 a 5 personas. */
export const CARD_COLORS = ['lime', 'coral', 'sky', 'sun'] as const;
export type CardColor = typeof CARD_COLORS[number];
export type CardKind = 'number' | 'pause' | 'turn' | 'two' | 'wild' | 'four';
export interface VitaCard { id: number; color: CardColor | null; kind: CardKind; value?: number }
export interface CardsState {
  hands: VitaCard[][]; deck: VitaCard[]; pile: VitaCard[]; color: CardColor; turn: number; way: 1 | -1;
  /** Carta recién robada que todavía se puede poner. */ drew: number | null;
  /** Se quedó con una carta y no avisó: la pueden cachar hasta que juegue alguien más. */ risk: number | null; safe: boolean[];
  sizes: number[]; stock: number; scores: number[]; goal: number; seed: number; round: number; deals: number; last: CardsLast | null; count: number;
  closed: { winner: number; points: number; hands: VitaCard[][] } | null; over?: GameEnd;
}
export type CardsMove = { type: 'card'; id: number; color?: CardColor; vita?: boolean } | { type: 'draw' } | { type: 'keep' } | { type: 'vita' } | { type: 'catch' };
export interface CardsLast { seat: number; type: CardsMove['type']; card?: VitaCard; color?: CardColor; /** A quién le tocó robar o perder turno. */ hit?: number; took?: number; vita?: boolean }

const DECK: VitaCard[] = (() => {
  const out: Array<Omit<VitaCard, 'id'>> = [];
  for (const color of CARD_COLORS) {
    for (let value = 0; value <= 9; value += 1) for (let copy = 0; copy < (value ? 2 : 1); copy += 1) out.push({ color, kind: 'number', value });
    for (const kind of ['pause', 'turn', 'two'] as const) out.push({ color, kind }, { color, kind });
  }
  for (let copy = 0; copy < 4; copy += 1) out.push({ color: null, kind: 'wild' }, { color: null, kind: 'four' });
  return out.map((card, id) => ({ id, ...card }));
})();
const HAND = 7;
export const cardPoints = ({ kind, value = 0 }: VitaCard): number => kind === 'number' ? value : kind === 'wild' || kind === 'four' ? 50 : 20;
export const fits = (card: VitaCard, state: Pick<CardsState, 'pile' | 'color'>): boolean => { const top = state.pile[state.pile.length - 1]; return !card.color || card.color === state.color || (card.kind === top.kind && (card.kind !== 'number' || card.value === top.value)); };

function deal(seats: number, seed: number, scores: number[], goal: number, round: number, starter: number): CardsState {
  const deck = shuffled(DECK, seeded(seed + round * 7919));
  const hands = Array.from({ length: seats }, () => deck.splice(0, HAND));
  // La primera siempre es un número, para empezar parejos.
  const first = deck.splice(deck.findIndex(({ kind }) => kind === 'number'), 1);
  return { hands, deck, pile: first, color: first[0].color!, turn: starter, way: 1, drew: null, risk: null, safe: hands.map(() => false), sizes: hands.map(({ length }) => length), stock: deck.length, scores, goal, seed, round, deals: 0, last: null, count: 0, closed: null };
}
/** Roba del mazo; si se acaba, revuelve lo jugado menos la carta de arriba. */
function take(state: CardsState, seat: number, count: number): CardsState {
  let { deck, pile, deals } = state;
  const got: VitaCard[] = [];
  for (let index = 0; index < count; index += 1) {
    if (!deck.length) { if (pile.length < 2) break; deals += 1; deck = shuffled(pile.slice(0, -1), seeded(state.seed + state.round * 7919 + deals * 104729)); pile = pile.slice(-1); }
    got.push(deck[0]);
    deck = deck.slice(1);
  }
  const hands = state.hands.map((hand, index) => index === seat ? [...hand, ...got] : hand);
  return { ...state, deck, pile, deals, hands, sizes: hands.map(({ length }) => length), stock: deck.length, safe: state.safe.map((safe, index) => index === seat ? false : safe) };
}
const after = (state: CardsState, steps = 1) => { const seats = state.hands.length; return ((state.turn + state.way * steps) % seats + seats) % seats; };

function finish(state: CardsState, winner: number): CardsState {
  const points = state.hands.reduce((sum, hand) => sum + hand.reduce((total, card) => total + cardPoints(card), 0), 0);
  const scores = state.scores.map((score, seat) => seat === winner ? score + points : score);
  const closed = { winner, points, hands: state.hands };
  if (scores[winner] >= state.goal) return { ...state, scores, closed, risk: null, over: { winners: [winner], reason: state.goal ? 'score' : 'empty', scores } };
  return { ...deal(state.hands.length, state.seed, scores, state.goal, state.round + 1, winner), closed, last: state.last, count: state.count };
}

export const cards: Engine<CardsState, CardsMove> = {
  start: (seats, seed, goal = 0) => deal(seats, seed, Array(seats).fill(0) as number[], goal, 0, seed % seats),
  turn: (state) => state.over ? -1 : state.turn,
  moves(state) {
    if (state.over) return [];
    const hand = state.hands[state.turn];
    const usable = hand.filter((card) => card.id >= 0 && fits(card, state) && (state.drew === null || card.id === state.drew));
    const out: CardsMove[] = usable.flatMap((card) => card.color ? [{ type: 'card' as const, id: card.id }] : CARD_COLORS.map((color) => ({ type: 'card' as const, id: card.id, color })));
    return [...out, state.drew === null ? { type: 'draw' } : { type: 'keep' }];
  },
  play(state, seat, move) {
    if (state.over || seat < 0 || seat >= state.hands.length) return null;
    const count = state.count + 1;
    // Avisar y cachar se puede fuera de turno.
    if (move.type === 'vita') return state.risk === seat ? { ...state, risk: null, safe: state.safe.map((safe, index) => index === seat || safe), last: { seat, type: 'vita' }, count, closed: null } : null;
    if (move.type === 'catch') { if (state.risk === null || state.risk === seat) return null; const hit = state.risk; return { ...take({ ...state, risk: null }, hit, 2), last: { seat, type: 'catch', hit, took: 2 }, count, closed: null }; }
    if (seat !== state.turn) return null;
    // Al jugar la siguiente persona, ya nadie puede cachar a la anterior.
    const base: CardsState = { ...state, risk: state.risk === seat ? state.risk : null, count, closed: null };
    if (move.type === 'draw') {
      if (state.drew !== null) return null;
      const drawn = take(base, seat, 1);
      const got = drawn.hands[seat].length > state.hands[seat].length ? drawn.hands[seat][drawn.hands[seat].length - 1] : null;
      const last: CardsLast = { seat, type: 'draw', took: got ? 1 : 0 };
      return got && fits(got, state) ? { ...drawn, risk: null, drew: got.id, last } : { ...drawn, risk: null, turn: after(state), last };
    }
    if (move.type === 'keep') return state.drew === null ? null : { ...base, drew: null, turn: after(state), last: { seat, type: 'keep' } };
    const card = state.hands[seat].find(({ id }) => id === move.id);
    if (!card || !fits(card, state) || (state.drew !== null && card.id !== state.drew) || (!card.color && !CARD_COLORS.includes(move.color as CardColor))) return null;
    const color = card.color ?? move.color!;
    const hands = state.hands.map((hand, index) => index === seat ? hand.filter(({ id }) => id !== card.id) : hand);
    const left = hands[seat].length;
    let next: CardsState = { ...base, hands, sizes: hands.map(({ length }) => length), pile: [...state.pile, card], color, drew: null, risk: left === 1 && !move.vita ? seat : null, safe: state.safe.map((safe, index) => index === seat ? left === 1 && Boolean(move.vita) : safe), last: { seat, type: 'card', card, color, ...(left === 1 && move.vita ? { vita: true } : {}) } };
    if (card.kind === 'turn') next.way = state.way === 1 ? -1 : 1;
    // Entre dos personas, el giro también salta el turno.
    const skips = card.kind === 'pause' || card.kind === 'two' || card.kind === 'four' || (card.kind === 'turn' && hands.length === 2);
    const hit = after(next);
    if (skips) { const took = card.kind === 'two' ? 2 : card.kind === 'four' ? 4 : 0; if (took) next = take(next, hit, took); next.last = { ...next.last!, hit, ...(took ? { took } : {}) }; }
    next.turn = after(next, skips ? 2 : 1);
    return left ? next : finish(next, seat);
  },
  end: (state) => state.over ?? null,
  view(state, seat) {
    if (state.over) return { ...state, seed: 0, deck: [] };
    const back = (): VitaCard => ({ id: -1, color: null, kind: 'wild' });
    return { ...state, seed: 0, deck: [], pile: state.pile.slice(-6), drew: state.turn === seat ? state.drew : null, hands: state.hands.map((hand, index) => index === seat ? hand : hand.map(back)) };
  },
  bot(state, level: Skill, random) {
    const hand = state.hands[state.turn];
    const usable = hand.filter((card) => fits(card, state) && (state.drew === null || card.id === state.drew));
    const vita = hand.length === 2 && random() < ({ 1: .55, 2: .85, 3: 1 } as Record<Skill, number>)[level];
    if (!usable.length) return state.drew === null ? { type: 'draw' } : { type: 'keep' };
    const counts = new Map(CARD_COLORS.map((color) => [color, hand.filter((card) => card.color === color).length]));
    const favorite = [...CARD_COLORS].sort((a, b) => counts.get(b)! - counts.get(a)! || random() - .5)[0];
    if (level === 1 && random() < .5) { const card = usable[Math.floor(random() * usable.length)]; return { type: 'card', id: card.id, ...(card.color ? {} : { color: favorite }), ...(vita ? { vita } : {}) }; }
    const danger = state.sizes[after(state)] <= 2;
    const value = (card: VitaCard) => {
      let total = cardPoints(card) * .12 + random() * .5;
      if (card.color) total += counts.get(card.color)! * .8;
      // Los comodines se guardan para cuando hacen falta.
      if (!card.color) total -= danger || hand.length <= 3 ? 0 : 9;
      if (danger && ['two', 'four', 'pause'].includes(card.kind)) total += level === 3 ? 12 : 6;
      return total;
    };
    const best = usable.map((card) => ({ card, value: value(card) })).sort((a, b) => b.value - a.value)[0].card;
    return { type: 'card', id: best.id, ...(best.color ? {} : { color: favorite }), ...(vita ? { vita } : {}) };
  },
};
