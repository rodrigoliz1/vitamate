import { seeded, shuffled, tell, type Engine, type GameEnd, type Skill, type Told } from './core.js';

/** VitaCards: quedarse sin cartas antes que los demás. De 2 a 5 personas. */
export const CARD_COLORS = ['lime', 'coral', 'sky', 'sun'] as const;
export type CardColor = typeof CARD_COLORS[number];
export type CardKind = 'number' | 'pause' | 'turn' | 'two' | 'wild' | 'four';
export interface VitaCard { id: number; color: CardColor | null; kind: CardKind; value?: number }
export type CardsEvent =
  | { type: 'deal'; round: number; starter: number; hands: VitaCard[][]; first: VitaCard; stock: number; scores: number[] }
  | { type: 'card'; seat: number; card: VitaCard; color: CardColor; way: 1 | -1; vita: boolean; /** Cuántas van acumuladas. */ due: number }
  | { type: 'take'; seat: number; cards: VitaCard[]; why: 'draw' | 'due' | 'catch'; stock: number }
  | { type: 'skip'; seat: number } | { type: 'keep'; seat: number } | { type: 'vita'; seat: number } | { type: 'catch'; seat: number; hit: number }
  | { type: 'close'; winner: number; points: number; scores: number[]; hands: VitaCard[][] };
/** Lo último que se guarda: alcanza para ponerse al día sin cargar la partida entera. */
const TRAIL = 40;
const note = (state: CardsState, ...events: CardsEvent[]): CardsState => { const next = tell<CardsEvent, CardsState>(state, ...events); return { ...next, trail: next.trail!.slice(-TRAIL) }; };
export interface CardsState {
  trail?: Array<Told<CardsEvent>>; told?: number;
  hands: VitaCard[][]; deck: VitaCard[]; pile: VitaCard[]; color: CardColor; turn: number; way: 1 | -1;
  /** Cartas de +2 y +4 acumuladas que alguien se va a llevar. Falta en partidas anteriores a esta regla. */ due?: number;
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

const plus = ({ kind }: VitaCard): number => kind === 'two' ? 2 : kind === 'four' ? 4 : 0;
/** Si esa carta se puede poner ahora. Con un +2 o +4 pendiente sólo se responde con otro, del color que sea. */
export const playable = (card: VitaCard, state: Pick<CardsState, 'pile' | 'color' | 'due' | 'drew'>): boolean => card.id >= 0 && (state.due ? plus(card) > 0 : fits(card, state) && (state.drew === null || card.id === state.drew));

function deal(seats: number, seed: number, scores: number[], goal: number, round: number, starter: number, before: Pick<CardsState, 'trail' | 'told'> = {}): CardsState {
  const deck = shuffled(DECK, seeded(seed + round * 7919));
  const hands = Array.from({ length: seats }, () => deck.splice(0, HAND));
  // La primera siempre es un número, para empezar parejos.
  const first = deck.splice(deck.findIndex(({ kind }) => kind === 'number'), 1);
  return note({ ...before, hands, deck, pile: first, color: first[0].color!, turn: starter, way: 1, due: 0, drew: null, risk: null, safe: hands.map(() => false), sizes: hands.map(({ length }) => length), stock: deck.length, scores, goal, seed, round, deals: 0, last: null, count: 0, closed: null }, { type: 'deal', round, starter, hands, first: first[0], stock: deck.length, scores });
}
/** Roba del mazo; si se acaba, revuelve lo jugado menos la carta de arriba. */
function take(state: CardsState, seat: number, count: number, why: 'draw' | 'due' | 'catch'): CardsState {
  let { deck, pile, deals } = state;
  const got: VitaCard[] = [];
  for (let index = 0; index < count; index += 1) {
    if (!deck.length) { if (pile.length < 2) break; deals += 1; deck = shuffled(pile.slice(0, -1), seeded(state.seed + state.round * 7919 + deals * 104729)); pile = pile.slice(-1); }
    got.push(deck[0]);
    deck = deck.slice(1);
  }
  const hands = state.hands.map((hand, index) => index === seat ? [...hand, ...got] : hand);
  return note({ ...state, deck, pile, deals, hands, sizes: hands.map(({ length }) => length), stock: deck.length, safe: state.safe.map((safe, index) => index === seat ? false : safe) }, { type: 'take', seat, cards: got, why, stock: deck.length });
}
const pick = ({ trail, told }: CardsState) => ({ trail, told });
const after = (state: CardsState, steps = 1) => { const seats = state.hands.length; return ((state.turn + state.way * steps) % seats + seats) % seats; };

function finish(before: CardsState, winner: number): CardsState {
  let state = before;
  const points = state.hands.reduce((sum, hand) => sum + hand.reduce((total, card) => total + cardPoints(card), 0), 0);
  const scores = state.scores.map((score, seat) => seat === winner ? score + points : score);
  const closed = { winner, points, hands: state.hands };
  state = note(state, { type: 'close', ...closed, scores });
  if (scores[winner] >= state.goal) return { ...state, scores, closed, risk: null, over: { winners: [winner], reason: state.goal ? 'score' : 'empty', scores } };
  return { ...deal(state.hands.length, state.seed, scores, state.goal, state.round + 1, winner, state), closed, last: state.last, count: state.count };
}

export const cards: Engine<CardsState, CardsMove> = {
  start: (seats, seed, goal = 0) => deal(seats, seed, Array(seats).fill(0) as number[], goal, 0, seed % seats),
  turn: (state) => state.over ? -1 : state.turn,
  moves(state) {
    if (state.over) return [];
    const hand = state.hands[state.turn];
    const usable = hand.filter((card) => playable(card, state));
    const out: CardsMove[] = usable.flatMap((card) => card.color ? [{ type: 'card' as const, id: card.id }] : CARD_COLORS.map((color) => ({ type: 'card' as const, id: card.id, color })));
    return [...out, state.drew === null ? { type: 'draw' } : { type: 'keep' }];
  },
  play(state, seat, move) {
    if (state.over || seat < 0 || seat >= state.hands.length) return null;
    const count = state.count + 1;
    // Avisar y cachar se puede fuera de turno.
    if (move.type === 'vita') return state.risk === seat ? { ...state, risk: null, safe: state.safe.map((safe, index) => index === seat || safe), last: { seat, type: 'vita' }, count, closed: null, ...pick(note(state, { type: 'vita', seat })) } : null;
    if (move.type === 'catch') { if (state.risk === null || state.risk === seat) return null; const hit = state.risk; return { ...take(note({ ...state, risk: null }, { type: 'catch', seat, hit }), hit, 2, 'catch'), last: { seat, type: 'catch', hit, took: 2 }, count, closed: null }; }
    if (seat !== state.turn) return null;
    // Al jugar la siguiente persona, ya nadie puede cachar a la anterior.
    const base: CardsState = { ...state, risk: state.risk === seat ? state.risk : null, count, closed: null };
    if (move.type === 'draw') {
      if (state.drew !== null) return null;
      // Llevarse lo acumulado cuesta el turno.
      if (state.due) return { ...take(base, seat, state.due, 'due'), due: 0, risk: null, turn: after(state), last: { seat, type: 'draw', took: state.due } };
      const drawn = take(base, seat, 1, 'draw');
      const got = drawn.hands[seat].length > state.hands[seat].length ? drawn.hands[seat][drawn.hands[seat].length - 1] : null;
      const last: CardsLast = { seat, type: 'draw', took: got ? 1 : 0 };
      return got && fits(got, state) ? { ...drawn, risk: null, drew: got.id, last } : { ...drawn, risk: null, turn: after(state), last };
    }
    if (move.type === 'keep') return state.drew === null ? null : { ...note(base, { type: 'keep', seat }), drew: null, turn: after(state), last: { seat, type: 'keep' } };
    const card = state.hands[seat].find(({ id }) => id === move.id);
    if (!card || !playable(card, state) || (!card.color && !CARD_COLORS.includes(move.color as CardColor))) return null;
    const color = card.color ?? move.color!;
    const hands = state.hands.map((hand, index) => index === seat ? hand.filter(({ id }) => id !== card.id) : hand);
    const left = hands[seat].length;
    const due = (state.due ?? 0) + plus(card);
    const told = note(base, { type: 'card', seat, card, color, way: card.kind === 'turn' ? state.way === 1 ? -1 : 1 : state.way, vita: left === 1 && Boolean(move.vita), due });
    let next: CardsState = { ...told, hands, sizes: hands.map(({ length }) => length), pile: [...state.pile, card], color, drew: null, risk: left === 1 && !move.vita ? seat : null, safe: state.safe.map((safe, index) => index === seat ? left === 1 && Boolean(move.vita) : safe), last: { seat, type: 'card', card, color, ...(left === 1 && move.vita ? { vita: true } : {}) } };
    if (card.kind === 'turn') next.way = state.way === 1 ? -1 : 1;
    const hit = after(next);
    if (plus(card)) {
      // Quien tiene otro +2 o +4 decide si responde. Si no tiene, o si la mano ya terminó, se lleva todo.
      if (left && hands[hit].some((item) => plus(item))) return { ...next, due, turn: hit };
      next = { ...take(next, hit, due, 'due'), due: 0, turn: after(next, 2), last: { ...next.last!, hit, took: due } };
    } else {
      // Entre dos personas, el giro también salta el turno.
      const skips = card.kind === 'pause' || (card.kind === 'turn' && hands.length === 2);
      if (skips) next = { ...note(next, { type: 'skip', seat: hit }), last: { ...next.last!, hit } };
      next.turn = after(next, skips ? 2 : 1);
    }
    return left ? next : finish(next, seat);
  },
  end: (state) => state.over ?? null,
  view(state, seat) {
    const back = (): VitaCard => ({ id: -1, color: null, kind: 'wild' });
    const trail = state.trail?.map((event) => event.type === 'deal' ? { ...event, hands: event.hands.map((hand, index) => index === seat ? hand : hand.map(back)) } : event.type === 'take' && event.seat !== seat ? { ...event, cards: event.cards.map(back) } : event);
    if (state.over) return { ...state, trail, seed: 0, deck: [] };
    return { ...state, trail, seed: 0, deck: [], pile: state.pile.slice(-6), drew: state.turn === seat ? state.drew : null, hands: state.hands.map((hand, index) => index === seat ? hand : hand.map(back)) };
  },
  bot(state, level: Skill, random) {
    const hand = state.hands[state.turn];
    const usable = hand.filter((card) => playable(card, state));
    const vita = hand.length === 2 && random() < ({ 1: .55, 2: .85, 3: 1 } as Record<Skill, number>)[level];
    if (!usable.length) return state.drew === null ? { type: 'draw' } : { type: 'keep' };
    const counts = new Map(CARD_COLORS.map((color) => [color, hand.filter((card) => card.color === color).length]));
    const favorite = [...CARD_COLORS].sort((a, b) => counts.get(b)! - counts.get(a)! || random() - .5)[0];
    if (level === 1 && random() < .8) { const card = usable[Math.floor(random() * usable.length)]; return { type: 'card', id: card.id, ...(card.color ? {} : { color: favorite }), ...(vita ? { vita } : {}) }; }
    const danger = state.sizes[after(state)] <= 2;
    const value = (card: VitaCard) => {
      let total = cardPoints(card) * .12 + random() * .5;
      if (card.color) total += counts.get(card.color)! * .8;
      // Los comodines se guardan para cuando hacen falta.
      if (!card.color) total -= danger || hand.length <= 3 ? 0 : 9;
      // Quien juega difícil responde con el +2 y guarda el +4, y se reserva uno para defenderse.
      if (level === 3 && !danger && plus(card)) total -= state.due ? card.kind === 'four' ? 6 : 0 : hand.length > 3 && hand.filter((item) => plus(item)).length === 1 ? 3 : 0;
      if (danger && ['two', 'four', 'pause'].includes(card.kind)) total += level === 3 ? 12 : 6;
      return total;
    };
    const best = usable.map((card) => ({ card, value: value(card) })).sort((a, b) => b.value - a.value)[0].card;
    return { type: 'card', id: best.id, ...(best.color ? {} : { color: favorite }), ...(vita ? { vita } : {}) };
  },
};
