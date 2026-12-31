import { chipsEnd } from './blackjack.js';
import { HIDDEN, TRIAL_CHIPS, shoeOf, tableBase } from './deck.js';
import { tell, type Engine, type GameEnd, type Skill, type Told } from './core.js';

/** Texas Hold'em sin límite, de dos a siete lugares. VITAMATE reparte y no juega: cada quien contra los demás. */
export type PokerAct = 'fold' | 'check' | 'call' | 'raise' | 'leave';
export type PokerMove = { type: Exclude<PokerAct, 'raise'> } | { type: 'raise'; /** Hasta cuánto sube su apuesta en esta ronda. */ amount: number };
export type PokerRank = 'high' | 'pair' | 'two' | 'three' | 'straight' | 'flush' | 'full' | 'four' | 'straightFlush' | 'royal';
export const POKER_NAMES: Record<PokerRank, string> = { high: 'Carta alta', pair: 'Par', two: 'Dos pares', three: 'Tercia', straight: 'Escalera', flush: 'Color', full: 'Full', four: 'Póker', straightFlush: 'Escalera de color', royal: 'Escalera real' };
export interface PokerPot { amount: number; winners: number[] }
export interface PokerClosed { board: number[]; /** Cartas de cada quien; sólo las de quienes llegaron a enseñarlas. */ holes: number[][]; pots: PokerPot[]; net: number[]; ranks: Array<PokerRank | null>; best: number[][]; shown: boolean }
export type PokerEvent =
  | { type: 'hand'; round: number; blind: number; button: number; stacks: number[] }
  | { type: 'blind'; seat: number; amount: number }
  | { type: 'deal'; /** En el orden en que se reparten. */ order: number[]; holes: number[][] }
  | { type: 'act'; seat: number; act: PokerAct; /** Fichas que puso. */ put: number; /** En cuánto quedó su apuesta. */ bet: number; allIn: boolean }
  | { type: 'street'; cards: number[] }
  | { type: 'show'; holes: number[][] }
  | { type: 'win'; closed: PokerClosed; stacks: number[] };
export interface PokerState {
  trail?: Array<Told<PokerEvent>>; told?: number;
  buyin: number; blind: number; stacks: number[]; /** Puesto en esta mano. */ total: number[]; /** Puesto en esta ronda de apuestas. */ bets: number[]; left: boolean[];
  holes: number[][]; board: number[]; deck: number[]; folded: boolean[]; acted: boolean[];
  button: number; small: number; big: number; turn: number; street: 0 | 1 | 2 | 3; current: number; /** Lo mínimo que puede crecer la apuesta. */ step: number;
  goal: number; seed: number; round: number; count: number;
  last: { seat: number; type: PokerAct; amount: number; allIn?: boolean } | null; closed: PokerClosed | null; over?: GameEnd;
}

// ---------- Valor de las manos ----------

const ORDER: readonly PokerRank[] = ['high', 'pair', 'two', 'three', 'straight', 'flush', 'full', 'four', 'straightFlush', 'royal'];
/** Carta más alta de una escalera dentro de ese conjunto de valores, o -1. El as también vale uno. */
function straightTop(mask: number): number {
  for (let top = 12; top >= 4; top -= 1) { const run = 0b11111 << top - 4; if ((mask & run) === run) return top; }
  return (mask & 0b1000000001111) === 0b1000000001111 ? 3 : -1;
}
/** Mejor mano de cinco entre las cartas dadas. A mayor número, mejor mano; igual número es empate. */
export function pokerScore(cards: number[]): number {
  const counts = new Array<number>(13).fill(0);
  const suits = [0, 0, 0, 0];
  const masks = [0, 0, 0, 0];
  let all = 0;
  for (const card of cards) { const rank = card % 13; const suit = Math.floor(card / 13); counts[rank] += 1; suits[suit] += 1; masks[suit] |= 1 << rank; all |= 1 << rank; }
  const pack = (kind: number, ranks: number[]) => ranks.slice(0, 5).concat(0, 0, 0, 0, 0).slice(0, 5).reduce((sum, rank) => sum * 13 + rank, kind);
  const flush = suits.findIndex((count) => count >= 5);
  if (flush >= 0) { const top = straightTop(masks[flush]); if (top >= 0) return pack(top === 12 ? 9 : 8, [top]); }
  const groups: number[][] = [[], [], [], [], []];
  for (let rank = 12; rank >= 0; rank -= 1) if (counts[rank]) groups[Math.min(4, counts[rank])].push(rank);
  const rest = (...used: number[]) => { const out: number[] = []; for (let rank = 12; rank >= 0; rank -= 1) if (counts[rank] && !used.includes(rank)) out.push(rank); return out; };
  if (groups[4].length) return pack(7, [groups[4][0], rest(groups[4][0])[0] ?? 0]);
  if (groups[3].length && (groups[3].length > 1 || groups[2].length)) return pack(6, [groups[3][0], Math.max(groups[3][1] ?? -1, groups[2][0] ?? -1)]);
  if (flush >= 0) { const out: number[] = []; for (let rank = 12; rank >= 0 && out.length < 5; rank -= 1) if (masks[flush] & 1 << rank) out.push(rank); return pack(5, out); }
  const top = straightTop(all);
  if (top >= 0) return pack(4, [top]);
  if (groups[3].length) return pack(3, [groups[3][0], ...rest(groups[3][0]).slice(0, 2)]);
  if (groups[2].length > 1) return pack(2, [groups[2][0], groups[2][1], rest(groups[2][0], groups[2][1])[0] ?? 0]);
  if (groups[2].length) return pack(1, [groups[2][0], ...rest(groups[2][0]).slice(0, 3)]);
  return pack(0, rest());
}
export const pokerRank = (score: number): PokerRank => ORDER[Math.floor(score / 13 ** 5)];
/** Las cinco cartas que forman la mejor mano, para señalarlas en la mesa. */
export function bestFive(cards: number[]): number[] {
  if (cards.length <= 5) return cards;
  const goal = pokerScore(cards);
  for (let a = 0; a < cards.length; a += 1) for (let b = a + 1; b < cards.length; b += 1) { const five = cards.filter((_, index) => index !== a && index !== b); if (five.length === 5 && pokerScore(five) === goal) return five; if (cards.length === 6) { const one = cards.filter((_, index) => index !== a); if (pokerScore(one) === goal) return one; } }
  return cards.slice(0, 5);
}

// ---------- La mano ----------

const seatsOf = (state: PokerState) => state.stacks.map((_, seat) => seat);
const inHand = (state: PokerState, seat: number): boolean => state.holes[seat].length > 0 && !state.folded[seat];
/** El que sigue en la mesa y cumple. */
function nextSeat(state: Pick<PokerState, 'stacks'>, from: number, good: (seat: number) => boolean): number {
  for (let step = 1; step <= state.stacks.length; step += 1) { const seat = (from + step) % state.stacks.length; if (good(seat)) return seat; }
  return -1;
}
function put(state: PokerState, seat: number, amount: number): PokerState {
  const much = Math.min(amount, state.stacks[seat]);
  const add = (list: number[], value: number) => list.map((item, index) => index === seat ? item + value : item);
  return { ...state, stacks: add(state.stacks, -much), bets: add(state.bets, much), total: add(state.total, much) };
}

function openHand(state: PokerState): PokerState {
  const seats = seatsOf(state);
  const ready = (seat: number) => !state.left[seat] && state.stacks[seat] > 0;
  const none = seats.map(() => 0);
  const clean: PokerState = { ...state, total: none, bets: none, holes: seats.map(() => []), board: [], deck: [], folded: seats.map(() => true), acted: seats.map(() => false), turn: -1, street: 0 };
  if (seats.filter(ready).length < 2) return { ...clean, over: chipsEnd(state.stacks, state.buyin, state.left.some(Boolean) ? 'left' : 'last') };
  if (state.goal && state.round >= state.goal) return { ...clean, over: chipsEnd(state.stacks, state.buyin, 'hands') };
  const round = state.round + 1;
  // Sin límite de manos, las ciegas suben cada ocho para que la mesa termine.
  const blind = tableBase(state.buyin) * (state.goal ? 1 : 2 ** Math.min(10, Math.floor((round - 1) / 8)));
  const button = nextSeat(state, state.button, ready);
  const two = seats.filter(ready).length === 2;
  const small = two ? button : nextSeat(state, button, ready);
  const big = nextSeat(state, small, ready);
  const deck = shoeOf(1, state.seed + round * 7919);
  const holes: number[][] = seats.map(() => []);
  for (let pass = 0; pass < 2; pass += 1) for (let step = 1; step <= seats.length; step += 1) { const seat = (button + step) % seats.length; if (ready(seat)) holes[seat].push(deck.shift()!); }
  const dealt = put(put({ ...clean, blind, round, button, small, big, holes, deck, folded: seats.map((seat) => !ready(seat)), current: blind, step: blind }, small, blind / 2), big, blind);
  // Se guarda lo de esta mano y la anterior: con eso basta para ponerse al día.
  const start = (state.trail ?? []).map(({ type }) => type).lastIndexOf('hand');
  const order = seats.map((_, step) => (button + step + 1) % seats.length).filter(ready);
  return pass(tell<PokerEvent, PokerState>({ ...dealt, trail: (state.trail ?? []).slice(Math.max(0, start)) }, { type: 'hand', round, blind, button, stacks: state.stacks }, { type: 'blind', seat: small, amount: dealt.bets[small] }, { type: 'blind', seat: big, amount: dealt.bets[big] }, { type: 'deal', order, holes }), big);
}
const openHoles = (state: PokerState, alive: number[]) => state.holes.map((hole, seat) => alive.includes(seat) ? hole : hole.map(() => HIDDEN));
const shownYet = ({ trail = [] }: PokerState): boolean => { const types = trail.map(({ type }) => type); return types.lastIndexOf('show') > types.lastIndexOf('hand'); };
/** A quién le toca, o la siguiente calle si ya nadie tiene que decidir. */
function pass(state: PokerState, from: number): PokerState {
  const alive = seatsOf(state).filter((seat) => inHand(state, seat));
  if (alive.length === 1) return finish(state);
  const withChips = alive.filter((seat) => state.stacks[seat] > 0);
  const owes = (seat: number) => state.bets[seat] < state.current;
  // Con todos los demás sin fichas ya no hay a quién apostarle: sólo falta igualar.
  const alone = withChips.length <= 1;
  const turn = nextSeat(state, from, (seat) => withChips.includes(seat) && (owes(seat) || (!alone && !state.acted[seat])));
  if (turn >= 0) return { ...state, turn };
  if (state.street === 3) return finish(state);
  // Si ya nadie puede apostar, las cartas se enseñan antes de abrir lo que falta.
  if (alone && !shownYet(state)) return pass(tell<PokerEvent, PokerState>(state, { type: 'show', holes: openHoles(state, alive) }), from);
  const deck = [...state.deck];
  deck.shift();
  const street = state.street + 1 as PokerState['street'];
  const board = [...state.board, ...deck.splice(0, street === 1 ? 3 : 1)];
  return pass({ ...tell<PokerEvent, PokerState>(state, { type: 'street', cards: board.slice(state.board.length) }), deck, board, street, bets: state.bets.map(() => 0), acted: state.acted.map(() => false), current: 0, step: state.blind }, state.button);
}
function finish(state: PokerState): PokerState {
  const seats = seatsOf(state);
  const alive = seats.filter((seat) => inHand(state, seat));
  const shown = alive.length > 1;
  const scores = seats.map((seat) => shown && alive.includes(seat) ? pokerScore([...state.holes[seat], ...state.board]) : -1);
  const stacks = [...state.stacks];
  const pots: PokerPot[] = [];
  let from = 0;
  // Un bote por cada nivel de apuesta: quien puso menos sólo compite por lo que alcanzó a cubrir.
  for (const level of [...new Set(alive.map((seat) => state.total[seat]))].sort((a, b) => a - b)) {
    const top = level === Math.max(...alive.map((seat) => state.total[seat])) ? Infinity : level;
    const amount = state.total.reduce((sum, chips) => sum + Math.max(0, Math.min(chips, top) - from), 0);
    const able = alive.filter((seat) => state.total[seat] >= level);
    from = level;
    if (!amount) continue;
    const best = Math.max(...able.map((seat) => scores[seat]));
    const winners = able.filter((seat) => scores[seat] === best).sort((a, b) => (a - state.button - 1 + seats.length) % seats.length - (b - state.button - 1 + seats.length) % seats.length);
    const share = Math.floor(amount / winners.length);
    winners.forEach((seat, index) => { stacks[seat] += share + (index < amount - share * winners.length ? 1 : 0); });
    const twin = pots.find((pot) => pot.winners.join() === winners.join());
    if (twin) twin.amount += amount; else pots.push({ amount, winners });
  }
  const closed: PokerClosed = {
    board: state.board, holes: state.holes.map((hole, seat) => shown && alive.includes(seat) ? hole : hole.map(() => HIDDEN)), pots, shown,
    net: seats.map((seat) => stacks[seat] - state.stacks[seat] - state.total[seat]), ranks: scores.map((score) => score < 0 ? null : pokerRank(score)), best: seats.map((seat) => scores[seat] < 0 ? [] : bestFive([...state.holes[seat], ...state.board])),
  };
  const seen = shown && !shownYet(state) ? tell<PokerEvent, PokerState>(state, { type: 'show', holes: closed.holes }) : state;
  return openHand({ ...tell<PokerEvent, PokerState>(seen, { type: 'win', closed, stacks }), stacks, closed });
}

export interface PokerOptions { call: number; canCheck: boolean; canRaise: boolean; min: number; max: number }
export function pokerOptions(state: PokerState, seat = state.turn): PokerOptions {
  const max = state.bets[seat] + state.stacks[seat];
  const call = Math.min(state.stacks[seat], Math.max(0, state.current - state.bets[seat]));
  const rivals = seatsOf(state).some((other) => other !== seat && inHand(state, other) && state.stacks[other] > 0);
  // Una subida incompleta de alguien que se quedó sin fichas no le devuelve a nadie el derecho de subir otra vez.
  return { call, canCheck: call === 0, canRaise: rivals && max > state.current && !state.acted[seat], min: Math.min(max, state.current + state.step), max };
}
export const pokerPot = (state: PokerState): number => state.total.reduce((sum, chips) => sum + chips, 0);

function play(state: PokerState, seat: number, move: PokerMove): PokerState | null {
  if (state.over || state.left[seat] !== false) return null;
  const mark = (list: boolean[]) => list.map((item, index) => item || index === seat);
  const plain: PokerState = { ...state, closed: null, count: state.count + 1, last: { seat, type: move.type, amount: 0 } };
  const said = (chips: number, allIn = false) => tell<PokerEvent, PokerState>(plain, { type: 'act', seat, act: move.type, put: chips, bet: state.bets[seat] + chips, allIn });
  if (move.type === 'leave') {
    const base = said(0);
    const left = { ...base, left: mark(base.left), folded: mark(base.folded) };
    const alive = seatsOf(left).filter((other) => inHand(left, other));
    if (alive.length === 1) return finish(left);
    return state.turn === seat ? pass(left, seat) : left;
  }
  if (seat !== state.turn) return null;
  const { call, canCheck, canRaise, min, max } = pokerOptions(state, seat);
  if (move.type === 'fold') { const base = said(0); return pass({ ...base, folded: mark(base.folded), acted: mark(base.acted) }, seat); }
  if (move.type === 'check') return canCheck ? pass({ ...said(0), acted: mark(state.acted) }, seat) : null;
  if (move.type === 'call') { const allIn = call === state.stacks[seat]; return canCheck ? null : pass({ ...put(said(call, allIn), seat, call), acted: mark(state.acted), last: { seat, type: 'call', amount: call, allIn } }, seat); }
  if (move.type !== 'raise' || !canRaise || !Number.isInteger(move.amount) || move.amount > max || (move.amount < min && move.amount !== max)) return null;
  const grew = move.amount - state.current;
  const full = grew >= state.step;
  const chips = move.amount - state.bets[seat];
  const allIn = move.amount === max;
  return pass({ ...put(said(chips, allIn), seat, chips), current: move.amount, step: full ? grew : state.step, acted: full ? state.acted.map((_, index) => index === seat) : mark(state.acted), last: { seat, type: 'raise', amount: move.amount, allIn } }, seat);
}

// ---------- Los bots ----------

/** Qué tan seguido ganaría esa mano, repartiendo al azar lo que no se ve. Nunca mira cartas ajenas. */
export function pokerOdds(hole: number[], board: number[], rivals: number, tries: number, random: () => number): number {
  const known = new Set([...hole, ...board]);
  const rest = Array.from({ length: 52 }, (_, card) => card).filter((card) => !known.has(card));
  const need = 5 - board.length + rivals * 2;
  let won = 0;
  for (let turn = 0; turn < tries; turn += 1) {
    for (let index = 0; index < need; index += 1) { const other = index + Math.floor(random() * (rest.length - index)); [rest[index], rest[other]] = [rest[other], rest[index]]; }
    const table = [...board, ...rest.slice(0, 5 - board.length)];
    const mine = pokerScore([...hole, ...table]);
    let ties = 1;
    let lost = false;
    for (let rival = 0; rival < rivals && !lost; rival += 1) { const at = 5 - board.length + rival * 2; const theirs = pokerScore([rest[at], rest[at + 1], ...table]); if (theirs > mine) lost = true; else if (theirs === mine) ties += 1; }
    if (!lost) won += 1 / ties;
  }
  return won / tries;
}
function bot(state: PokerState, level: Skill, random: () => number): PokerMove {
  const seat = state.turn;
  const { call, canCheck, canRaise, min, max } = pokerOptions(state, seat);
  const rivals = seatsOf(state).filter((other) => other !== seat && inHand(state, other)).length;
  const odds = pokerOdds(state.holes[seat], state.board, rivals, ({ 1: 60, 2: 160, 3: 320 })[level], random) + (random() - .5) * ({ 1: .22, 2: .1, 3: .04 })[level];
  const fair = 1 / (rivals + 1);
  const pot = pokerPot(state);
  const price = call / (pot + call || 1);
  const raiseTo = (share: number): PokerMove => { const wish = Math.round((state.current + (pot + call) * share) / 2) * 2; const amount = Math.max(min, Math.min(max, wish)); return { type: 'raise', amount: amount > max * .8 ? max : amount }; };
  const strong = odds > Math.min(.86, fair * 1.7);
  const good = odds > Math.min(.7, fair * 1.3);
  const brave = random() < ({ 1: .3, 2: .55, 3: .7 })[level];
  if (canRaise && strong && brave) return raiseTo(.55 + random() * .5);
  if (canCheck) return canRaise && ((good && brave && random() < .55) || random() < ({ 1: .03, 2: .06, 3: .1 })[level]) ? raiseTo(.4 + random() * .3) : { type: 'check' };
  // Pagar tiene que valer la pena; el nivel fácil paga de más.
  const slack = ({ 1: -.12, 2: 0, 3: .03 })[level] + (call >= state.stacks[seat] * .5 ? .06 : 0);
  return odds > price + slack || (call <= state.blind / 2 && odds > fair * .6) ? { type: 'call' } : { type: 'fold' };
}

const masked = (holes: number[][], seat: number) => holes.map((hole, index) => index === seat ? hole : hole.map(() => HIDDEN));
export const poker: Engine<PokerState, PokerMove> = {
  start(seats, seed, goal = 0, chips = TRIAL_CHIPS) {
    const each = <T>(value: T): T[] => Array.from({ length: seats }, () => value);
    return openHand({ buyin: chips, blind: 0, stacks: each(chips), total: each(0), bets: each(0), left: each<boolean>(false), holes: each<number[]>([]), board: [], deck: [], folded: each<boolean>(true), acted: each<boolean>(false), button: seed % seats, small: -1, big: -1, turn: -1, street: 0, current: 0, step: 0, goal, seed, round: 0, count: 0, last: null, closed: null });
  },
  turn: (state) => state.over ? -1 : state.turn,
  moves(state) {
    if (state.over) return [];
    const { canCheck, canRaise, min, max } = pokerOptions(state);
    return [canCheck ? { type: 'check' } : { type: 'call' }, { type: 'fold' }, ...(canRaise ? [{ type: 'raise' as const, amount: min }, ...(max > min ? [{ type: 'raise' as const, amount: max }] : [])] : [])];
  },
  play,
  end: (state) => state.over ?? null,
  view: (state, seat) => ({ ...state, seed: 0, deck: [], holes: masked(state.holes, seat), trail: state.trail?.map((event) => event.type === 'deal' ? { ...event, holes: masked(event.holes, seat) } : event) }),
  bot,
};
