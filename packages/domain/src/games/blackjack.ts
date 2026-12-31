import { HIDDEN, TRIAL_CHIPS, rankOfCard, shoeOf, tableBase } from './deck.js';
import { tell, type Engine, type GameEnd, type GameOutcome, type Told } from './core.js';

/**
 * Blackjack como en el Strip de Las Vegas: seis barajas, la casa se planta en todos los 17, el blackjack paga 3 a 2
 * y el seguro 2 a 1. Se dobla con cualquier par de cartas, también después de separar; se separa hasta tener cuatro manos
 * y los ases separados reciben una sola carta. De una a cinco personas, todas contra la casa.
 */
export type BlackjackResult = 'blackjack' | 'win' | 'push' | 'lose' | 'bust';
export interface Backer { seat: number; amount: number }
export interface BlackjackHand { cards: number[]; bet: number; doubled?: boolean; split?: boolean; done?: boolean; result?: BlackjackResult; /** Lo que regresó en total, con lo apostado. */ paid?: number; /** Amistades que pusieron parte de esta apuesta: cada una gana o pierde lo suyo. */ backers?: Backer[] }
/** Alguien pide ayuda: fichas para seguir jugando, o lo que le falta para doblar o dividir. */
export interface BlackjackAsk { from: number; to: number; want: 'chips' | 'double' | 'split'; /** Lo que falta; cero si la otra persona decide. */ amount: number }
/** Fichas prestadas que se cobran solas la próxima vez que gane una mano. */
export interface BlackjackLoan { from: number; to: number; amount: number }
export interface BlackjackClosed { dealer: number[]; hands: BlackjackHand[][]; insured: number[]; /** Ganancia o pérdida de cada quien en la mano. */ net: number[] }
export type BlackjackEvent =
  | { type: 'open'; stacks: number[] }
  | { type: 'bet'; seat: number; amount: number }
  | { type: 'deal'; round: number; cards: number[][]; up: number; shuffled: boolean }
  | { type: 'insure'; seat: number; amount: number }
  | { type: 'act'; seat: number; at: number; act: 'hit' | 'stand' | 'double' | 'split'; /** Lo que salió del mazo. */ cards: number[]; backer?: Backer }
  | { type: 'leave'; seat: number }
  | { type: 'ask'; ask: BlackjackAsk }
  | { type: 'deny'; ask: BlackjackAsk }
  | { type: 'lend'; from: number; to: number; amount: number; how: 'loan' | 'gift' | 'join' }
  | { type: 'repay'; from: number; to: number; amount: number }
  | { type: 'turn'; /** La tapada de la casa. */ card: number }
  | { type: 'draw'; card: number }
  | { type: 'pay'; closed: BlackjackClosed; stacks: number[] };
export interface BlackjackState {
  trail?: Array<Told<BlackjackEvent>>; told?: number;
  buyin: number; base: number; stacks: number[]; /** Fichas en juego de cada quien en esta mano. */ total: number[]; left: boolean[];
  phase: 'bet' | 'insurance' | 'play'; turn: number; /** Mano que se juega, si separó. */ at: number;
  /** Nulo mientras no decide; cero es no jugar esta mano. */ bets: Array<number | null>; insured: Array<number | null>;
  hands: BlackjackHand[][]; dealer: number[]; shoe: number[]; stock: number; shoes: number;
  goal: number; seed: number; round: number; count: number;
  last: { seat: number; type: BlackjackMove['type'] } | null; closed: BlackjackClosed | null; over?: GameEnd;
  asks?: BlackjackAsk[]; loans?: BlackjackLoan[]; /** A quién ya le dijeron que no en esta mano. */ denied?: Array<[from: number, to: number]>;
}
export type BlackjackMove = { type: 'bet'; amount: number } | { type: 'ask'; to: number; want: BlackjackAsk['want'] } | { type: 'lend'; to: number; amount: number; gift: boolean } | { type: 'deny'; to: number } | { type: 'hit' | 'stand' | 'double' | 'split' | 'insure' | 'decline' | 'leave' };

const DECKS = 6;
const SHUFFLE_AT = 78;
const worth = (card: number): number => { const rank = rankOfCard(card); return rank === 12 ? 11 : rank >= 8 ? 10 : rank + 2; };
/** Total de una mano. `soft` dice si un as todavía vale once. */
export function blackjackTotal(cards: number[]): { total: number; soft: boolean } {
  const seen = cards.filter((card) => card !== HIDDEN);
  let total = seen.reduce((sum, card) => sum + worth(card), 0);
  let aces = seen.filter((card) => rankOfCard(card) === 12).length;
  while (total > 21 && aces) { total -= 10; aces -= 1; }
  return { total, soft: aces > 0 };
}
const natural = ({ cards, split }: Pick<BlackjackHand, 'cards' | 'split'>): boolean => cards.length === 2 && !split && blackjackTotal(cards).total === 21;
const even = (chips: number): number => Math.floor(chips / 2) * 2;
/** Entre cuánto y cuánto puede apostar ese lugar. */
export const betRange = (state: Pick<BlackjackState, 'stacks' | 'base'>, seat: number): { min: number; max: number } => { const max = even(state.stacks[seat]); return { min: Math.min(state.base, max), max }; };
const playing = (state: BlackjackState, seat: number): boolean => !state.left[seat] && state.stacks[seat] + state.total[seat] >= 2;

/** Quién ganó según las fichas con que terminó. Sirve para blackjack y para póker. */
export function chipsEnd(stacks: number[], buyin: number, reason: GameEnd['reason']): GameEnd {
  const results = stacks.map((chips): GameOutcome => chips > buyin ? 'win' : chips === buyin ? 'draw' : 'loss');
  const winners = stacks.map((_, seat) => seat).filter((seat) => results[seat] === 'win').sort((a, b) => stacks[b] - stacks[a]);
  return { winners, reason, scores: stacks, results };
}

/** Pasa fichas de una persona a otra; nunca toca lo apostado. */
const hand = (state: BlackjackState, from: number, to: number, amount: number): BlackjackState => ({ ...state, stacks: state.stacks.map((chips, seat) => seat === from ? chips - amount : seat === to ? chips + amount : chips) });
/** Paga lo que se pueda de lo que debe alguien. A quien ya se levantó no se le puede pagar. */
function repay(state: BlackjackState, who: number): BlackjackState {
  let next = state;
  const rest: BlackjackLoan[] = [];
  for (const loan of state.loans ?? []) {
    if (loan.to !== who || state.left[loan.from]) { if (!state.left[loan.from]) rest.push(loan); continue; }
    const amount = Math.min(loan.amount, next.stacks[who]);
    if (amount) next = tell<BlackjackEvent, BlackjackState>(hand(next, who, loan.from, amount), { type: 'repay', from: who, to: loan.from, amount });
    if (loan.amount > amount) rest.push({ ...loan, amount: loan.amount - amount });
  }
  return { ...next, loans: rest };
}
const repayAll = (state: BlackjackState): BlackjackState => (state.loans ?? []).reduce((now, { to }) => repay(now, to), state);

function openRound(before: BlackjackState): BlackjackState {
  // Al terminar la mesa se liquida lo que siga pendiente.
  const last = Boolean(before.goal && before.round >= before.goal);
  const state: BlackjackState = { ...(last ? repayAll(before) : before), asks: [], denied: [] };
  const seats = state.stacks.map((_, seat) => seat);
  const ready = seats.filter((seat) => playing(state, seat));
  // Se guarda lo de esta mano y la anterior: con eso basta para ponerse al día.
  const start = (state.trail ?? []).map(({ type }) => type).lastIndexOf('open');
  const next: BlackjackState = { ...tell<BlackjackEvent, BlackjackState>({ ...state, trail: (state.trail ?? []).slice(Math.max(0, start)) }, { type: 'open', stacks: state.stacks }), phase: 'bet', at: 0, total: seats.map(() => 0), bets: seats.map((seat) => ready.includes(seat) ? null : 0), insured: seats.map(() => null), hands: seats.map(() => []), dealer: [], turn: ready[0] ?? -1 };
  if (!ready.length) return { ...next, turn: -1, over: chipsEnd(state.stacks, state.buyin, seats.some((seat) => state.left[seat]) ? 'left' : 'broke') };
  if (state.goal && state.round >= state.goal) return { ...next, turn: -1, over: chipsEnd(state.stacks, state.buyin, 'hands') };
  return next;
}

function deal(state: BlackjackState): BlackjackState {
  const bets = state.bets as number[];
  const seats = bets.map((_, seat) => seat).filter((seat) => bets[seat] > 0);
  if (!seats.length) return openRound(state);
  const fresh = state.shoe.length < SHUFFLE_AT;
  const shoes = state.shoes + (fresh ? 1 : 0);
  const shoe = fresh ? shoeOf(DECKS, state.seed + shoes * 7919) : [...state.shoe];
  const dealer: number[] = [];
  const cards = bets.map(() => [] as number[]);
  for (let pass = 0; pass < 2; pass += 1) { for (const seat of seats) cards[seat].push(shoe.shift()!); dealer.push(shoe.shift()!); }
  const hands = cards.map((hand, seat) => hand.length ? [{ cards: hand, bet: bets[seat], ...(natural({ cards: hand }) ? { done: true } : {}) }] : []);
  const next: BlackjackState = { ...tell<BlackjackEvent, BlackjackState>(state, { type: 'deal', round: state.round + 1, cards, up: dealer[0], shuffled: fresh }), shoe, shoes, stock: shoe.length, dealer, hands, closed: null, round: state.round + 1 };
  if (rankOfCard(dealer[0]) === 12) {
    const insured = hands.map((hand, seat) => hand.length && state.stacks[seat] >= bets[seat] / 2 ? null : 0);
    const open = firstOpen(insured);
    return open >= 0 ? { ...next, phase: 'insurance', insured, turn: open } : peek({ ...next, insured });
  }
  return peek(next);
}
/** La casa mira su carta tapada: si tiene blackjack la mano termina ahí. */
const peek = (state: BlackjackState): BlackjackState => blackjackTotal(state.dealer).total === 21 ? settle(state) : advance({ ...state, phase: 'play', at: 0 });

/** Pasa a la mano que sigue; si ya no hay, juega la casa. */
function advance(state: BlackjackState): BlackjackState {
  for (let seat = 0; seat < state.hands.length; seat += 1) {
    const at = state.hands[seat].findIndex(({ done }) => !done);
    if (at >= 0) return { ...state, turn: seat, at };
  }
  const { dealer, shoe } = { dealer: [...state.dealer], shoe: [...state.shoe] };
  const alive = state.hands.flat().some((hand) => blackjackTotal(hand.cards).total <= 21 && !natural(hand));
  while (alive && blackjackTotal(dealer).total < 17) dealer.push(shoe.shift()!);
  // Se voltea la tapada y luego sale cada carta.
  return settle({ ...state, dealer, shoe, stock: shoe.length });
}
function settle(state: BlackjackState): BlackjackState {
  const house = blackjackTotal(state.dealer).total;
  const houseNatural = natural({ cards: state.dealer });
  const stacks = [...state.stacks];
  const insured = state.insured.map((amount) => amount ?? 0);
  const hands = state.hands.map((list, seat) => list.map((hand): BlackjackHand => {
    const mine = blackjackTotal(hand.cards).total;
    const result: BlackjackResult = mine > 21 ? 'bust' : natural(hand) ? houseNatural ? 'push' : 'blackjack' : houseNatural ? 'lose' : house > 21 || mine > house ? 'win' : mine === house ? 'push' : 'lose';
    const paid = result === 'blackjack' ? hand.bet * 2.5 : result === 'win' ? hand.bet * 2 : result === 'push' ? hand.bet : 0;
    stacks[seat] += paid;
    return { ...hand, done: true, result, paid };
  }));
  insured.forEach((amount, seat) => { if (amount && houseNatural) stacks[seat] += amount * 3; });
  // Quien puso parte de una apuesta se lleva su parte de lo que regresó.
  hands.forEach((list, seat) => list.forEach(({ backers = [], paid = 0, bet }) => backers.forEach((friend) => { const share = paid * friend.amount / bet; stacks[seat] -= share; if (!state.left[friend.seat]) stacks[friend.seat] += share; })));
  const net = stacks.map((chips, seat) => chips - state.stacks[seat] - state.total[seat]);
  const closed: BlackjackClosed = { dealer: state.dealer, hands, insured, net };
  const [, hidden, ...drawn] = state.dealer;
  let next: BlackjackState = { ...tell<BlackjackEvent, BlackjackState>(state, { type: 'turn', card: hidden }, ...drawn.map((card) => ({ type: 'draw' as const, card })), { type: 'pay', closed, stacks }), stacks, closed };
  net.forEach((won, seat) => { if (won > 0) next = repay(next, seat); });
  return openRound(next);
}
const spend = (state: BlackjackState, seat: number, amount: number): BlackjackState => ({ ...state, stacks: state.stacks.map((chips, index) => index === seat ? chips - amount : chips), total: state.total.map((chips, index) => index === seat ? chips + amount : chips) });
const firstOpen = (list: Array<number | null>): number => list.findIndex((item) => item === null);

export function blackjackMoves(state: BlackjackState): Array<BlackjackMove['type']> {
  if (state.over || state.phase !== 'play') return [];
  const hand = state.hands[state.turn]?.[state.at];
  if (!hand) return [];
  const two = hand.cards.length === 2;
  const funds = state.stacks[state.turn] >= hand.bet;
  if (blackjackHold(state)) return ['hit', 'stand'];
  return ['hit', 'stand', ...(two && funds ? ['double' as const] : []), ...(two && funds && worth(hand.cards[0]) === worth(hand.cards[1]) && state.hands[state.turn].length < 4 ? ['split' as const] : [])];
}

/** Lo que podría hacer con esta mano si alguien le completa las fichas. */
export function blackjackShort(state: BlackjackState, seat: number): Array<'double' | 'split'> {
  if (state.over || state.phase !== 'play' || state.turn !== seat) return [];
  const { cards, bet } = state.hands[seat]?.[state.at] ?? { cards: [], bet: 0 };
  if (cards.length !== 2 || state.stacks[seat] >= bet) return [];
  return ['double', ...(worth(cards[0]) === worth(cards[1]) && state.hands[seat].length < 4 ? ['split' as const] : [])];
}
/** Sin fichas ni para la apuesta mínima, y sin nada en juego. */
export const blackjackBare = (state: BlackjackState, seat: number): boolean => !state.over && !state.left[seat] && !state.total[seat] && state.stacks[seat] < Math.min(state.base, state.buyin);
/** A quién se le puede pedir: sigue en la mesa, le alcanza y no ha dicho que no en esta mano. */
export function blackjackFriends(state: BlackjackState, seat: number, want: BlackjackAsk['want']): number[] {
  const need = want === 'chips' ? 2 : (state.hands[seat]?.[state.at]?.bet ?? Infinity) - state.stacks[seat];
  return state.stacks.flatMap((chips, other) => other !== seat && !state.left[other] && chips >= need && !(state.denied ?? []).some(([from, to]) => from === seat && to === other) ? [other] : []);
}
/** La petición que detiene la mesa: mientras no contesten, no se puede doblar ni dividir. */
export const blackjackHold = (state: BlackjackState): BlackjackAsk | null => state.over ? null : (state.asks ?? []).find(({ want }) => want !== 'chips') ?? null;

function help(state: BlackjackState, seat: number, move: Extract<BlackjackMove, { type: 'ask' | 'lend' | 'deny' }>): BlackjackState | null {
  const asks = state.asks ?? [];
  if (move.type === 'ask') {
    const short = move.want === 'chips' ? blackjackBare(state, seat) : blackjackShort(state, seat).includes(move.want);
    if (!short || asks.some(({ from }) => from === seat) || !blackjackFriends(state, seat, move.want).includes(move.to)) return null;
    const ask: BlackjackAsk = { from: seat, to: move.to, want: move.want, amount: move.want === 'chips' ? 0 : state.hands[seat][state.at].bet - state.stacks[seat] };
    return tell<BlackjackEvent, BlackjackState>({ ...state, asks: [...asks, ask] }, { type: 'ask', ask });
  }
  const ask = asks.find(({ from, to }) => from === move.to && to === seat);
  if (!ask) return null;
  const rest = { ...state, asks: asks.filter((item) => item !== ask) };
  if (move.type === 'deny') return tell<BlackjackEvent, BlackjackState>({ ...rest, denied: [...state.denied ?? [], [ask.from, seat]] }, { type: 'deny', ask });
  if (ask.want === 'chips') {
    if (!Number.isInteger(move.amount) || move.amount < 2 || move.amount > state.stacks[seat]) return null;
    const next = tell<BlackjackEvent, BlackjackState>({ ...hand(rest, seat, ask.from, move.amount), loans: move.gift ? state.loans ?? [] : [...state.loans ?? [], { from: seat, to: ask.from, amount: move.amount }] }, { type: 'lend', from: seat, to: ask.from, amount: move.amount, how: move.gift ? 'gift' : 'loan' });
    // Si todavía se está apostando, entra de una vez a esta mano.
    // Y si prestó hasta lo último, ya no apuesta en ésta.
    return state.phase === 'bet' ? { ...next, bets: next.bets.map((bet, index) => index === ask.from ? null : index === seat && bet === null && next.stacks[seat] < 2 ? 0 : bet), turn: next.turn !== seat && next.bets[next.turn] === null ? next.turn : ask.from } : next;
  }
  if (state.stacks[seat] < ask.amount) return null;
  const how = move.gift ? 'gift' as const : 'join' as const;
  const told = tell<BlackjackEvent, BlackjackState>(rest, { type: 'lend', from: seat, to: ask.from, amount: ask.amount, how });
  return move.gift ? play(hand(told, seat, ask.from, ask.amount), ask.from, { type: ask.want }) : play(told, ask.from, { type: ask.want }, { seat, amount: ask.amount });
}

function play(before: BlackjackState, seat: number, move: BlackjackMove, backer?: Backer): BlackjackState | null {
  if (before.over || before.left[seat] !== false) return null;
  if (move.type === 'ask' || move.type === 'lend' || move.type === 'deny') { const next = help({ ...before, count: before.count + 1 }, seat, move); return next && { ...next, last: { seat, type: move.type } }; }
  // Si quien pidió decide jugar sin esperar, o alguien se levanta, su petición se retira.
  const state: BlackjackState = (before.asks ?? []).some(({ from, to, want }) => (from === seat && (want !== 'chips' || move.type === 'leave')) || (to === seat && move.type === 'leave')) ? { ...before, asks: before.asks!.filter(({ from, to, want }) => !(from === seat && (want !== 'chips' || move.type === 'leave')) && !(to === seat && move.type === 'leave')) } : before;
  const plain: BlackjackState = { ...state, count: state.count + 1, last: { seat, type: move.type } };
  const said = (event: BlackjackEvent) => tell<BlackjackEvent, BlackjackState>(plain, event);
  if (move.type === 'leave') {
    // Antes de levantarse devuelve lo que pueda; y a quien le ayudó en su mano se le regresa lo que puso.
    const told = repay(said({ type: 'leave', seat }), seat);
    const base = (state.hands[seat] ?? []).flatMap(({ backers = [] }) => backers).reduce((now, friend) => !now.left[friend.seat] ? spend(now, friend.seat, -friend.amount) : now, told);
    const left = base.left.map((gone, index) => gone || index === seat);
    if (state.phase === 'bet') { const bets = base.bets.map((bet, index) => index === seat ? bet ?? 0 : bet); const returned = base.bets[seat] ?? 0; const next = { ...spend(base, seat, -returned), left, bets: bets.map((bet, index) => index === seat ? 0 : bet) }; const open = firstOpen(next.bets); return open >= 0 ? { ...next, turn: open } : deal(next); }
    // A media mano, lo que ya apostó se queda en la mesa.
    const none = <T>(list: T[], value: T) => list.map((item, index) => index === seat ? value : item);
    const stood: BlackjackState = { ...base, left, total: none(base.total, 0), insured: none(base.insured, 0), hands: none(base.hands, []) };
    if (state.phase === 'insurance') { const open = firstOpen(stood.insured); return open >= 0 ? { ...stood, turn: open } : peek(stood); }
    return advance(stood);
  }
  if (state.phase === 'bet') {
    if (move.type !== 'bet' || state.bets[seat] !== null) return null;
    const { min, max } = betRange(state, seat);
    if (!Number.isInteger(move.amount) || (move.amount !== 0 && (move.amount < min || move.amount > max || move.amount % 2))) return null;
    const base = said({ type: 'bet', seat, amount: move.amount });
    const next = { ...spend(base, seat, move.amount), bets: base.bets.map((bet, index) => index === seat ? move.amount : bet) };
    const open = firstOpen(next.bets);
    return open >= 0 ? { ...next, turn: open } : deal(next);
  }
  if (state.phase === 'insurance') {
    if ((move.type !== 'insure' && move.type !== 'decline') || state.insured[seat] !== null) return null;
    const amount = move.type === 'insure' ? state.hands[seat][0].bet / 2 : 0;
    // Pudo prestar fichas mientras decidía.
    if (state.stacks[seat] < amount) return null;
    const base = said({ type: 'insure', seat, amount });
    const next = { ...spend(base, seat, amount), insured: base.insured.map((item, index) => index === seat ? amount : item) };
    const open = firstOpen(next.insured);
    return open >= 0 ? { ...next, turn: open } : peek(next);
  }
  if (seat !== state.turn || !(backer ? move.type === 'double' || move.type === 'split' : blackjackMoves(state).includes(move.type))) return null;
  const shoe = [...state.shoe];
  const own = state.hands[seat][state.at];
  /** Lo que pone quien juega; el resto lo cubre su amistad. */
  const wager = (next: BlackjackState) => backer ? spend(spend(next, seat, own.bet - backer.amount), backer.seat, backer.amount) : spend(next, seat, own.bet);
  const put = (next: BlackjackState, ...fresh: BlackjackHand[]) => advance({ ...next, shoe, stock: shoe.length, hands: next.hands.map((list, index) => index === seat ? [...list.slice(0, state.at), ...fresh, ...list.slice(state.at + 1)] : list) });
  const { at } = state;
  if (move.type === 'stand') return put(said({ type: 'act', seat, at, act: 'stand', cards: [] }), { ...own, done: true });
  if (move.type === 'split') {
    const aces = rankOfCard(own.cards[0]) === 12;
    const halves = own.cards.map((card, half): BlackjackHand => { const cards = [card, shoe.shift()!]; const friends = half ? backer ? [backer] : undefined : own.backers; return { cards, bet: own.bet, split: true, ...(friends ? { backers: friends } : {}), ...(aces || blackjackTotal(cards).total === 21 ? { done: true } : {}) }; });
    return put(wager(said({ type: 'act', seat, at, act: 'split', cards: halves.map(({ cards }) => cards[1]), ...(backer ? { backer } : {}) })), ...halves);
  }
  const cards = [...own.cards, shoe.shift()!];
  if (move.type === 'double') return put(wager(said({ type: 'act', seat, at, act: 'double', cards: cards.slice(-1), ...(backer ? { backer } : {}) })), { ...own, cards, bet: own.bet * 2, doubled: true, done: true, ...(backer ? { backers: [...own.backers ?? [], backer] } : {}) });
  return put(said({ type: 'act', seat, at, act: 'hit', cards: cards.slice(-1) }), { ...own, cards, ...(blackjackTotal(cards).total >= 21 ? { done: true } : {}) });
}

/** Lo que conviene según la estrategia básica para estas reglas. */
export function adviseBlackjack(state: BlackjackState): BlackjackMove['type'] | null {
  if (state.phase === 'insurance') return 'decline';
  const can = blackjackMoves(state);
  if (!can.length) return null;
  const { cards } = state.hands[state.turn][state.at];
  const up = worth(state.dealer[0]);
  const { total, soft } = blackjackTotal(cards);
  const between = (from: number, to: number) => up >= from && up <= to;
  if (can.includes('split')) {
    const pair = worth(cards[0]);
    if (pair === 11 || pair === 8 || (pair === 9 && up !== 7 && up < 10) || (pair === 7 && up <= 7) || (pair === 6 && up <= 6) || (pair === 4 && between(5, 6)) || (pair <= 3 && up <= 7)) return 'split';
  }
  const double = (other: BlackjackMove['type']) => can.includes('double') ? 'double' : other;
  if (soft) {
    if (total >= 19) return 'stand';
    if (total === 18) return between(3, 6) ? double('stand') : up >= 9 ? 'hit' : 'stand';
    if ((total === 17 && between(3, 6)) || (total >= 15 && between(4, 6)) || (total >= 13 && between(5, 6))) return double('hit');
    return 'hit';
  }
  if (total >= 17) return 'stand';
  if (total >= 13) return up <= 6 ? 'stand' : 'hit';
  if (total === 12) return between(4, 6) ? 'stand' : 'hit';
  if ((total === 11 && up <= 10) || (total === 10 && up <= 9) || (total === 9 && between(3, 6))) return double('hit');
  return 'hit';
}

export const blackjack: Engine<BlackjackState, BlackjackMove> = {
  start(seats, seed, goal = 0, chips = TRIAL_CHIPS) {
    const each = <T>(value: T): T[] => Array.from({ length: seats }, () => value);
    return openRound({ buyin: chips, base: tableBase(chips), stacks: each(chips), total: each(0), left: each<boolean>(false), phase: 'bet', turn: 0, at: 0, bets: each<number | null>(null), insured: each<number | null>(null), hands: each<BlackjackHand[]>([]), dealer: [], shoe: [], stock: 0, shoes: 0, goal, seed, round: 0, count: 0, last: null, closed: null });
  },
  // Mientras pide para doblar o dividir, le toca contestar a su amistad.
  turn: (state) => state.over ? -1 : blackjackHold(state)?.to ?? state.turn,
  moves: (state) => state.over ? [] : state.phase === 'bet' ? [{ type: 'bet', amount: betRange(state, state.turn).min }] : state.phase === 'insurance' ? [...(state.stacks[state.turn] >= (state.hands[state.turn][0]?.bet ?? 0) / 2 ? [{ type: 'insure' } as const] : []), { type: 'decline' }] : blackjackMoves(state).map((type) => ({ type }) as BlackjackMove),
  play: (state, seat, move) => play(state, seat, move),
  end: (state) => state.over ?? null,
  // Las cartas de las personas van descubiertas; sólo se tapan la segunda de la casa y las que faltan por salir.
  view: (state) => ({ ...state, shoe: [], seed: 0, dealer: state.dealer.map((card, index) => index === 1 ? HIDDEN : card) }),
  bot: (state) => state.phase === 'bet' ? { type: 'bet', amount: betRange(state, state.turn).min } : { type: adviseBlackjack(state) ?? 'stand' } as BlackjackMove,
};
