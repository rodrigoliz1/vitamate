import { seeded, shuffled, tell, type Engine, type GameEnd, type Told } from '../core.js';
import { CITY_CREDIT, CITY_OPEN, CITY_RULES, CITY_VERSION, FREE_STOP, JAIL, START, TRAVEL, type CityCard, type CityRules, type CityTile, type Deck } from './rules.js';
import { cityBot } from './bot.js';

/** Quién paga o recibe: un lugar, el botín del Banco Central, o el sistema. */
export type Purse = number | 'pot' | 'bank';
export type MoneyWhy = 'start' | 'buy' | 'auction' | 'rent' | 'tax' | 'card' | 'fine' | 'build' | 'sell' | 'loan' | 'repay' | 'pot' | 'trade' | 'broke' | 'quit';
export interface Side { tiles: number[]; cash: number }
/** `by`: a quién le toca contestar. Mandar una propuesta es confirmarla; cualquier cambio pide otra vez la respuesta del otro lado. */
export interface Trade { from: number; to: number; by: number; give: Side; take: Side }
export interface Auction { tile: number; bid: number; leader: number | null; live: number[]; seat: number }
export type OutWhy = 'broke' | 'quit' | 'idle';
export type CityPhase = 'roll' | 'buy' | 'auction' | 'travel' | 'market' | 'debt' | 'manage' | 'over';
export type CityEvent =
  | { type: 'open'; order: number[] }
  | { type: 'turn'; seat: number; round: number }
  | { type: 'dice'; seat: number; dice: [number, number] }
  | { type: 'move'; seat: number; from: number; steps: number }
  | { type: 'jump'; seat: number; to: number }
  | { type: 'money'; from: Purse; to: Purse; amount: number; why: MoneyWhy; tile?: number }
  | { type: 'own'; tile: number; seat: number | null; how: 'buy' | 'auction' | 'trade' | 'free' | 'take' }
  | { type: 'level'; tile: number; seat: number; level: number; up: boolean }
  | { type: 'loan'; tile: number; seat: number; on: boolean }
  | { type: 'card'; seat: number; card: string }
  | { type: 'jail'; seat: number; on: boolean; how?: 'card' | 'pay' | 'double' | 'time' | 'tile' | 'triple' }
  /** Sacó dobles: vuelve a tirar. */
  | { type: 'again'; seat: number }
  /** No salieron dobles en la cárcel: cuántos intentos quedan. */
  | { type: 'stay'; seat: number; left: number }
  | { type: 'auction'; tile: number; bid: number }
  | { type: 'bid'; seat: number; amount: number }
  | { type: 'drop'; seat: number }
  | { type: 'unsold'; tile: number }
  | { type: 'offer'; trade: Trade }
  | { type: 'answer'; seat: number; yes: boolean; trade: Trade }
  | { type: 'debt'; seat: number; amount: number }
  | { type: 'out'; seat: number; why: OutWhy }
  | { type: 'end'; end: GameEnd };
export interface Tally { bought: number; worth: number; trades: number; pots: number }
export interface CityState {
  rules: number; goal: number; seed: number; /** Jugadas hechas. */ count: number; /** Cuántas veces se pidió azar. */ draws: number;
  order: number[]; at: number; round: number; phase: CityPhase;
  pos: number[]; cash: number[]; out: Array<OutWhy | null>;
  /** Intentos ya hechos en la cárcel; nulo si está libre. */
  jail: Array<number | null>;
  /** Dobles seguidos de este turno. */ doubles?: number;
  /** Cartas de salida guardadas, descuento pendiente y renta a la mitad pendiente. */
  passes: string[][]; discount: boolean[]; slump: boolean[];
  owner: Array<number | null>; level: number[]; loan: boolean[];
  pot: number; dice: [number, number] | null; card: string | null;
  decks: Record<Deck, { draw: string[]; gone: string[] }>;
  auction: Auction | null; trade: Trade | null; offers: number;
  debt: { seat: number; amount: number; to: Purse; why: MoneyWhy; tile?: number; /** Pasos que faltan al pagar la salida de la cárcel. */ steps?: number } | null;
  tally: Tally[]; result: GameEnd | null;
  /** Lo último que pasó: sirve para contarlo en pantalla, para ponerse al día y para el historial. */ trail?: Array<Told<CityEvent>>; told?: number; /** Hasta qué evento se había contado antes de la última jugada. */ since?: number;
}
export type CityMove =
  | { type: 'roll' | 'buy' | 'pass' | 'drop' | 'agree' | 'refuse' | 'cancel' | 'end' }
  | { type: 'bail'; how: 'pay' | 'card' }
  | { type: 'bid'; amount: number }
  | { type: 'go'; steps: number }
  | { type: 'build' | 'sell' | 'loan' | 'repay'; tile: number }
  | { type: 'offer'; to: number; give: Side; take: Side }
  | { type: 'quit'; why?: 'quit' | 'idle' };

const KEEP = 120;
export const rulesOf = (state: Pick<CityState, 'rules'>): CityRules => CITY_RULES[state.rules];
export const tileAt = (state: Pick<CityState, 'rules'>, tile: number) => rulesOf(state).board[tile];
const cityAt = (state: Pick<CityState, 'rules'>, tile: number): CityTile | null => { const found = tileAt(state, tile); return found?.kind === 'city' ? found : null; };
export const cardOf = (id: string, version = CITY_VERSION): CityCard | undefined => CITY_RULES[version].cards.find((item) => item.id === id);
const put = <T>(list: readonly T[], index: number, value: T): T[] => list.map((item, at) => at === index ? value : item);

// ---------- Cuentas ----------

type Holdings = Pick<CityState, 'rules' | 'owner' | 'level' | 'loan'>;
export const seatOf = (state: Pick<CityState, 'order' | 'at'>): number => state.order[state.at];
export const active = (state: Pick<CityState, 'out'>): number[] => state.out.flatMap((why, seat) => why ? [] : [seat]);
export const citiesOf = (state: Holdings, seat: number): number[] => state.owner.flatMap((owner, tile) => owner === seat ? [tile] : []);
export const districtTiles = (state: Pick<CityState, 'rules'>, tile: number): number[] => { const found = cityAt(state, tile); return found ? rulesOf(state).board.flatMap((item, index) => item.kind === 'city' && item.district === found.district ? [index] : []) : []; };
export const fullDistrict = (state: Holdings, tile: number): boolean => state.owner[tile] !== null && districtTiles(state, tile).every((item) => state.owner[item] === state.owner[tile]);
export const baseRent = (rules: CityRules, price: number): number => Math.round(price * rules.rent.base / rules.rent.round) * rules.rent.round;
/** Lo que paga quien cae ahí hoy. Una ciudad financiada no cobra. */
export function rentOf(state: Holdings, tile: number, level = state.level[tile]): number {
  const found = cityAt(state, tile);
  if (!found || state.loan[tile]) return 0;
  const rules = rulesOf(state);
  // Con el grupo de color completo, el terreno sin casas cobra el doble.
  if (found.rents) return found.rents[level] * (level === 0 && fullDistrict(state, tile) ? 1 + rules.rent.district : 1);
  return Math.round(baseRent(rules, found.price) * rules.rent.levels[level] * (level === 0 && fullDistrict(state, tile) ? 1 + rules.rent.district : 1));
}
export const buildCost = (state: Pick<CityState, 'rules'>, tile: number, level: number, discount = false): number => {
  const found = cityAt(state, tile);
  return Math.round((found?.house ?? (found?.price ?? 0) * (rulesOf(state).build.costs[level] ?? 0)) * (discount ? .75 : 1));
};
export const refundOf = (state: Pick<CityState, 'rules'>, tile: number, level: number): number => Math.floor(buildCost(state, tile, level) * rulesOf(state).build.refund);
export const loanOf = (state: Pick<CityState, 'rules'>, tile: number): number => Math.round((cityAt(state, tile)?.price ?? 0) * rulesOf(state).loan.gives);
export const repayCost = (state: Pick<CityState, 'rules'>, tile: number): number => Math.ceil(loanOf(state, tile) * (1 + rulesOf(state).loan.fee));
const refunds = (state: Holdings, tile: number): number => { let sum = 0; for (let level = 1; level <= state.level[tile]; level += 1) sum += refundOf(state, tile, level); return sum; };
/** Valor de la ciudad con lo construido y menos lo que debe. */
export const equityOf = (state: Holdings, tile: number): number => (cityAt(state, tile)?.price ?? 0) + refunds(state, tile) - (state.loan[tile] ? repayCost(state, tile) : 0);
export const estateOf = (state: Holdings, seat: number): number => citiesOf(state, seat).reduce((sum, tile) => sum + equityOf(state, tile), 0);
export const worthOf = (state: Holdings & Pick<CityState, 'cash'>, seat: number): number => state.cash[seat] + estateOf(state, seat);
/** Todo lo que podría juntar vendiendo mejoras y financiando. */
export const liquidOf = (state: Holdings & Pick<CityState, 'cash'>, seat: number): number => state.cash[seat] + citiesOf(state, seat).reduce((sum, tile) => sum + refunds(state, tile) + (state.loan[tile] ? 0 : loanOf(state, tile)), 0);

/** Hasta cuánto puede quedar debiendo alguien al pagar una obligación. Comprar, construir u ofrecer siempre pide tener el dinero. */
export const creditOf = (state: Pick<CityState, 'goal'>): number => state.goal === CITY_OPEN ? CITY_CREDIT : 0;
/** Lo que falta juntar para poder pagar lo pendiente. */
export const shortOf = (state: CityState): number => state.debt ? Math.max(0, state.debt.amount - creditOf(state) - state.cash[state.debt.seat]) : 0;

const ownsGroup = (state: Holdings, seat: number, tile: number): boolean => state.owner[tile] === seat && fullDistrict(state, tile);
/** En las clásicas, un grupo con casas no se financia ni se cambia: primero se venden. */
export const groupBuilt = (state: Holdings, tile: number): boolean => rulesOf(state).classic && districtTiles(state, tile).some((item) => state.level[item] > 0);
export const canBuild = (state: CityState, seat: number, tile: number): boolean => {
  const { build, classic } = rulesOf(state);
  if (classic) return state.level[tile] < build.names.length - 1 && ownsGroup(state, seat, tile) && districtTiles(state, tile).every((item) => !state.loan[item] && state.level[item] >= state.level[tile])
    && state.cash[seat] >= buildCost(state, tile, state.level[tile] + 1, state.discount[seat]);
  return state.owner[tile] === seat && !state.loan[tile] && state.jail[seat] === null && state.level[tile] < build.costs.length - 1
    && districtTiles(state, tile).filter((item) => state.owner[item] === seat).length >= build.need && state.cash[seat] >= buildCost(state, tile, state.level[tile] + 1, state.discount[seat]);
};
export const canSell = (state: CityState, seat: number, tile: number): boolean => state.owner[tile] === seat && state.level[tile] > 0 && (!rulesOf(state).classic || districtTiles(state, tile).every((item) => state.level[item] <= state.level[tile]));
export const canLoan = (state: CityState, seat: number, tile: number): boolean => state.owner[tile] === seat && !state.loan[tile] && state.level[tile] === 0 && !groupBuilt(state, tile);
export const canRepay = (state: CityState, seat: number, tile: number): boolean => state.owner[tile] === seat && state.loan[tile] && state.cash[seat] >= repayCost(state, tile);
export const minBid = (state: CityState): number => state.auction ? state.auction.leader === null ? state.auction.bid : state.auction.bid + rulesOf(state).auction.step : 0;
const sideOk = (state: CityState, seat: number, side: Side): boolean => Number.isInteger(side.cash) && side.cash >= 0 && side.cash <= Math.max(0, state.cash[seat]) && new Set(side.tiles).size === side.tiles.length && side.tiles.every((tile) => state.owner[tile] === seat && !groupBuilt(state, tile)) && side.tiles.length + side.cash > 0;
/** Los dos lados ponen algo que de verdad tienen. */
export const tradeOk = (state: CityState, trade: Pick<Trade, 'from' | 'to' | 'give' | 'take'>): boolean => trade.from !== trade.to && !state.out[trade.from] && !state.out[trade.to] && state.out[trade.to] !== undefined && sideOk(state, trade.from, trade.give) && sideOk(state, trade.to, trade.take);

// ---------- Pasos ----------

const random = (state: CityState): [() => number, CityState] => [seeded(state.seed ^ Math.imul(state.draws + 1, 0x9e3779b1)), { ...state, draws: state.draws + 1 }];
/** Todo el dinero se mueve por aquí: sale de un lado y entra al otro, una sola vez y con su renglón. */
function money(state: CityState, from: Purse, to: Purse, amount: number, why: MoneyWhy, tile?: number): CityState {
  if (amount <= 0) return state;
  const cash = [...state.cash];
  let { pot } = state;
  if (typeof from === 'number') cash[from] -= amount; else if (from === 'pot') pot -= amount;
  if (typeof to === 'number') cash[to] += amount; else if (to === 'pot') pot += amount;
  return tell<CityEvent, CityState>({ ...state, cash, pot }, { type: 'money', from, to, amount, why, ...(tile === undefined ? {} : { tile }) });
}
const shop = (state: CityState): Purse => rulesOf(state).salesFeedPot ? 'pot' : 'bank';
const own = (state: CityState, tile: number, seat: number | null, how: 'buy' | 'auction' | 'trade' | 'free' | 'take'): CityState => tell<CityEvent, CityState>({ ...state, owner: put(state.owner, tile, seat) }, { type: 'own', tile, seat, how });
const count = (state: CityState, seat: number, change: Partial<Tally>): CityState => ({ ...state, tally: put(state.tally, seat, { ...state.tally[seat], ...change }) });

function finish(state: CityState, reason: 'last' | 'score' | 'bankrupt'): CityState {
  const scores = state.cash.map((_, seat) => state.out[seat] ? 0 : worthOf(state, seat));
  let winners = active(state);
  // Patrimonio, luego efectivo, luego ciudades, luego valor inmobiliario. Si todo empata, ganan juntos.
  for (const value of [(seat: number) => scores[seat], (seat: number) => state.cash[seat], (seat: number) => citiesOf(state, seat).length, (seat: number) => estateOf(state, seat)]) {
    const top = Math.max(...winners.map(value));
    winners = winners.filter((seat) => value(seat) === top);
  }
  const end: GameEnd = { winners, reason, scores };
  return tell<CityEvent, CityState>({ ...state, phase: 'over', auction: null, trade: null, debt: null, result: end }, { type: 'end', end });
}
function nextTurn(state: CityState): CityState {
  if (active(state).length < 2) return finish(state, 'last');
  let { at, round } = state;
  do { at += 1; if (at === state.order.length) { at = 0; round += 1; } } while (state.out[state.order[at]]);
  if (state.goal !== CITY_OPEN && round > state.goal) return finish(state, 'score');
  return tell<CityEvent, CityState>({ ...state, at, round, phase: 'roll', auction: null, trade: null, debt: null, offers: 0, doubles: 0 }, { type: 'turn', seat: state.order[at], round });
}
/** Ya resolvió la casilla. Si no tiene nada que administrar, su turno termina solo. */
function manage(state: CityState): CityState {
  const seat = seatOf(state);
  if (state.doubles && state.jail[seat] === null && !state.out[seat]) return tell<CityEvent, CityState>({ ...state, phase: 'roll', debt: null }, { type: 'again', seat });
  return !citiesOf(state, seat).length || state.jail[seat] !== null ? nextTurn(state) : { ...state, phase: 'manage', debt: null };
}

/** Sale de la partida: sus ciudades quedan libres y sus cartas vuelven al mazo. */
function leave(before: CityState, seat: number, why: OutWhy): CityState {
  let state = before;
  for (const tile of citiesOf(state, seat)) state = own({ ...state, level: put(state.level, tile, 0), loan: put(state.loan, tile, false) }, tile, null, 'free');
  if (why !== 'broke') state = money(state, seat, 'bank', state.cash[seat], 'quit');
  const { opportunity } = state.decks;
  state = { ...state, out: put(state.out, seat, why), jail: put(state.jail, seat, null), decks: { ...state.decks, opportunity: { ...opportunity, gone: [...opportunity.gone, ...state.passes[seat]] } }, passes: put(state.passes, seat, []) };
  return tell<CityEvent, CityState>(state, { type: 'out', seat, why });
}
/** Lo liquida todo; quien cobra recibe lo que se juntó, que siempre es menos que la deuda. */
function broke(before: CityState, seat: number, to: Purse, tile?: number): CityState {
  let state = before;
  const heir = rulesOf(state).classic && typeof to === 'number' ? to : null;
  for (const item of citiesOf(state, seat)) {
    state = money(state, 'bank', seat, refunds(state, item), 'sell', item);
    // En las clásicas, si cobra una persona, se queda con las ciudades como están; sólo se venden las casas.
    if (heir !== null) state = own({ ...state, level: put(state.level, item, 0) }, item, heir, 'take');
    else if (!state.loan[item]) state = money(state, 'bank', seat, loanOf(state, item), 'loan', item);
  }
  state = money(state, seat, to, state.cash[seat], 'broke', tile);
  state = leave(state, seat, 'broke');
  return active(state).length < 2 ? finish(state, 'last') : state.goal === CITY_OPEN ? finish(state, 'bankrupt') : nextTurn(state);
}
/** Cobra una obligación. Si no le alcanza pero podría juntarlo, se queda en liquidación; si ni así, quiebra. Donde hay crédito, el saldo puede quedar bajo cero. */
function charge(state: CityState, seat: number, amount: number, to: Purse, why: MoneyWhy, more: { tile?: number; steps?: number } = {}): CityState {
  const credit = creditOf(state);
  if (state.cash[seat] + credit >= amount) { const paid = { ...money(state, seat, to, amount, why, more.tile), debt: null }; return more.steps ? walk(paid, seat, more.steps) : manage(paid); }
  if (liquidOf(state, seat) + credit < amount) return broke({ ...state, debt: null }, seat, to, more.tile);
  return tell<CityEvent, CityState>({ ...state, phase: 'debt', debt: { seat, amount, to, why, ...more } }, { type: 'debt', seat, amount });
}

function walk(before: CityState, seat: number, steps: number): CityState {
  const size = rulesOf(before).board.length;
  const from = before.pos[seat];
  let state = tell<CityEvent, CityState>({ ...before, pos: put(before.pos, seat, (from + steps) % size) }, { type: 'move', seat, from, steps });
  if (from + steps >= size) state = money(state, 'bank', seat, rulesOf(state).award, 'start', START);
  return land(state, seat);
}
function land(state: CityState, seat: number): CityState {
  const at = state.pos[seat];
  const tile = tileAt(state, at);
  if (tile.kind === 'city') {
    const owner = state.owner[at];
    if (owner === null) return state.cash[seat] >= tile.price ? { ...state, phase: 'buy' } : openAuction(state, at);
    if (owner === seat) return manage(state);
    let rent = rentOf(state, at);
    if (!rent) return manage(state);
    let next = state;
    if (state.slump[owner]) { rent = Math.round(rent * .5); next = { ...state, slump: put(state.slump, owner, false) }; }
    return charge(next, seat, rent, owner, 'rent', { tile: at });
  }
  if (tile.kind === 'tax') return charge(state, seat, tile.amount, 'pot', 'tax', { tile: at });
  if (tile.kind === 'event') return drawCard(state, seat, tile.deck);
  if (at === FREE_STOP) {
    const next = state.pot > 0 ? count(money(state, 'pot', seat, state.pot, 'pot', at), seat, { pots: state.tally[seat].pots + 1 }) : state;
    return rulesOf(state).classic ? manage(next) : { ...next, phase: 'market', offers: 0 };
  }
  if (at === JAIL && rulesOf(state).classic) return arrest(state, seat, 'tile');
  if (at === TRAVEL) return { ...state, phase: 'travel' };
  return manage(state);
}
/** A la cárcel: ahí termina su turno, aunque haya sacado dobles, y no cobra en Inicio. */
function arrest(before: CityState, seat: number, how?: 'tile' | 'triple'): CityState {
  const events: CityEvent[] = [...(before.pos[seat] === JAIL ? [] : [{ type: 'jump', seat, to: JAIL } as const]), { type: 'jail', seat, on: true, ...(how ? { how } : {}) }];
  return nextTurn(tell<CityEvent, CityState>({ ...before, pos: put(before.pos, seat, JAIL), jail: put(before.jail, seat, 0) }, ...events));
}
function drawCard(before: CityState, seat: number, deck: Deck): CityState {
  let state = before;
  if (!state.decks[deck].draw.length) { const [roll, next] = random(state); state = { ...next, decks: { ...next.decks, [deck]: { draw: shuffled(next.decks[deck].gone, roll), gone: [] } } }; }
  const [id, ...draw] = state.decks[deck].draw;
  const { effect } = cardOf(id, state.rules)!;
  const keep = effect.type === 'release';
  state = tell<CityEvent, CityState>({ ...state, card: id, decks: { ...state.decks, [deck]: { draw, gone: keep ? state.decks[deck].gone : [...state.decks[deck].gone, id] } } }, { type: 'card', seat, card: id });
  if (effect.type === 'credit') return manage(money(state, 'bank', seat, effect.amount, 'card'));
  if (effect.type === 'perCity') return manage(money(state, 'bank', seat, Math.min(effect.cap, effect.amount * citiesOf(state, seat).length), 'card'));
  if (effect.type === 'discount') return manage({ ...state, discount: put(state.discount, seat, true) });
  if (effect.type === 'slump') return manage({ ...state, slump: put(state.slump, seat, true) });
  if (effect.type === 'release') return manage({ ...state, passes: put(state.passes, seat, [...state.passes[seat], id]) });
  if (effect.type === 'move') return walk(state, seat, effect.steps);
  if (effect.type === 'goto') { const size = rulesOf(state).board.length; return walk(state, seat, (effect.tile - state.pos[seat] + size) % size || size); }
  if (effect.type === 'jail') return arrest(state, seat);
  const due = effect.type === 'pay' ? effect.amount : effect.type === 'repairs' ? citiesOf(state, seat).reduce((sum, tile) => sum + (state.level[tile] > 4 ? effect.hotel : state.level[tile] * effect.house), 0) : Math.min(effect.cap, effect.amount * citiesOf(state, seat).reduce((sum, tile) => sum + state.level[tile], 0));
  return due ? charge(state, seat, due, 'pot', 'card') : manage(state);
}

// ---------- Subasta ----------

function openAuction(state: CityState, tile: number): CityState {
  const from = Math.round(cityAt(state, tile)!.price * rulesOf(state).auction.from);
  const at = state.at;
  // Contesta primero quien sigue; quien no quiso comprarla ofrece al final.
  const live = [...state.order.slice(at + 1), ...state.order.slice(0, at + 1)].filter((seat) => !state.out[seat] && state.cash[seat] >= from);
  const next = tell<CityEvent, CityState>({ ...state, phase: 'auction', auction: { tile, bid: from, leader: null, live, seat: live[0] ?? -1 } }, { type: 'auction', tile, bid: from });
  return live.length ? next : closeAuction(next);
}
function closeAuction(state: CityState): CityState {
  const { tile, bid, leader } = state.auction!;
  if (leader === null) return manage(tell<CityEvent, CityState>({ ...state, auction: null }, { type: 'unsold', tile }));
  const paid = own(money({ ...state, auction: null }, leader, shop(state), bid, 'auction', tile), tile, leader, 'auction');
  return manage(count(paid, leader, { bought: paid.tally[leader].bought + 1 }));
}
/** Pasa la palabra a quien sigue y todavía puede ofrecer. */
function passBid(state: CityState): CityState {
  const auction = state.auction!;
  const need = minBid(state);
  const from = auction.live.indexOf(auction.seat);
  const ring = [...auction.live.slice(from + 1), ...auction.live.slice(0, from + 1)];
  const live = ring.filter((seat) => seat === auction.leader || state.cash[seat] >= need);
  const seat = live.find((item) => item !== auction.leader);
  return seat === undefined ? closeAuction(state) : { ...state, auction: { ...auction, live, seat } };
}

// ---------- Jugadas ----------

function roll(before: CityState, seat: number): CityState {
  const [next, drawn] = random(before);
  const dice: [number, number] = [1 + Math.floor(next() * 6), 1 + Math.floor(next() * 6)];
  let state = tell<CityEvent, CityState>({ ...drawn, dice }, { type: 'dice', seat, dice });
  const steps = dice[0] + dice[1];
  const tries = state.jail[seat];
  const { classic } = rulesOf(state);
  if (tries === null) {
    if (!classic) return walk(state, seat, steps);
    const doubles = dice[0] === dice[1] ? (state.doubles ?? 0) + 1 : 0;
    // Tres dobles seguidos: a la cárcel sin mover la ficha por el tablero.
    return doubles === 3 ? arrest(state, seat, 'triple') : walk({ ...state, doubles }, seat, steps);
  }
  const free = (how: 'double' | 'time') => tell<CityEvent, CityState>({ ...state, jail: put(state.jail, seat, null) }, { type: 'jail', seat, on: false, how });
  if (dice[0] === dice[1]) return walk(free('double'), seat, steps);
  const left = rulesOf(state).jail.tries - tries - 1;
  if (left > 0) return nextTurn(classic ? tell<CityEvent, CityState>({ ...state, jail: put(state.jail, seat, tries + 1) }, { type: 'stay', seat, left }) : { ...state, jail: put(state.jail, seat, tries + 1) });
  state = free('time');
  return charge(state, seat, rulesOf(state).jail.fine, 'pot', 'fine', { steps });
}
function trade(before: CityState, deal: Trade): CityState {
  let state = before;
  const { from, to, give, take } = deal;
  state = money(state, from, to, give.cash, 'trade');
  state = money(state, to, from, take.cash, 'trade');
  for (const tile of give.tiles) state = own(state, tile, to, 'trade');
  for (const tile of take.tiles) state = own(state, tile, from, 'trade');
  state = count(state, from, { trades: state.tally[from].trades + 1, bought: state.tally[from].bought + take.tiles.length });
  return count(state, to, { trades: state.tally[to].trades + 1, bought: state.tally[to].bought + give.tiles.length });
}

export function cityTurn(state: CityState): number {
  if (state.phase === 'over') return -1;
  if (state.phase === 'auction') return state.auction!.seat;
  if (state.phase === 'debt') return state.debt!.seat;
  return state.trade ? state.trade.by : seatOf(state);
}

function act(state: CityState, seat: number, move: CityMove): CityState | null {
  const { phase } = state;
  if (phase === 'over' || state.out[seat] !== null) return null;
  if (move.type === 'quit') {
    const turn = seatOf(state);
    const next = leave(state, seat, move.why === 'idle' ? 'idle' : 'quit');
    if (active(next).length < 2) return finish(next, 'last');
    if (next.auction) {
      const { auction } = next;
      const live = auction.live.filter((item) => item !== seat);
      // Si iba ganando quien se fue, se vuelve a ofrecer desde el principio entre quienes seguían.
      if (auction.leader === seat) {
        const from = Math.round(cityAt(next, auction.tile)!.price * rulesOf(next).auction.from);
        const still = live.filter((item) => next.cash[item] >= from);
        const again = { ...next, auction: { ...auction, bid: from, leader: null, live: still, seat: still[0] ?? -1 } };
        return still.length ? again : closeAuction(again);
      }
      const open = { ...next, auction: { ...auction, live } };
      return auction.seat === seat ? passBid({ ...next, auction: { ...auction, live, seat: before(auction.live, seat) } }) : open;
    }
    // Lo que se le debía a quien se fue ya no se cobra.
    if (next.debt?.to === seat) return manage({ ...next, debt: null });
    if (seat === turn) return nextTurn({ ...next, trade: null, debt: null });
    return next.trade && (next.trade.from === seat || next.trade.to === seat) ? { ...next, trade: null } : next;
  }
  // Quien mandó la propuesta la puede retirar mientras no le contesten.
  if (move.type === 'cancel') return state.trade && seat !== state.trade.by && (seat === state.trade.from || seat === state.trade.to) ? tell<CityEvent, CityState>({ ...state, trade: null }, { type: 'answer', seat, yes: false, trade: state.trade }) : null;
  if (seat !== cityTurn(state)) return null;

  if (phase === 'auction') {
    const auction = state.auction!;
    if (move.type === 'drop') return passBid(tell<CityEvent, CityState>({ ...state, auction: { ...auction, live: auction.live.filter((item) => item !== seat || item === auction.leader), seat: before(auction.live, seat) } }, { type: 'drop', seat }));
    if (move.type !== 'bid' || !Number.isInteger(move.amount) || move.amount < minBid(state) || move.amount > state.cash[seat]) return null;
    return passBid(tell<CityEvent, CityState>({ ...state, auction: { ...auction, bid: move.amount, leader: seat } }, { type: 'bid', seat, amount: move.amount }));
  }
  if (state.trade) {
    const deal = state.trade;
    if (move.type === 'refuse') return tell<CityEvent, CityState>({ ...state, trade: null }, { type: 'answer', seat, yes: false, trade: deal });
    if (move.type === 'agree') return tradeOk(state, deal) ? { ...trade(tell<CityEvent, CityState>(state, { type: 'answer', seat, yes: true, trade: deal }), deal), trade: null } : { ...state, trade: null };
    if (move.type !== 'offer') return null;
    // Contraoferta: la misma mesa, con los lados vistos desde quien contesta.
    const other = seat === deal.from ? deal.to : deal.from;
    return move.to === other ? offer(state, seat, move) : null;
  }
  if (move.type === 'offer') return canOffer(state) ? offer(state, seat, move) : null;
  if ((phase === 'market' || phase === 'manage') && move.type === 'end') return phase === 'market' ? manage(state) : nextTurn(state);
  if (phase === 'buy') {
    const at = state.pos[seat];
    if (move.type === 'pass') return openAuction(state, at);
    if (move.type !== 'buy' || state.cash[seat] < cityAt(state, at)!.price) return null;
    const next = own(money(state, seat, shop(state), cityAt(state, at)!.price, 'buy', at), at, seat, 'buy');
    return manage(count(next, seat, { bought: next.tally[seat].bought + 1 }));
  }
  if (phase === 'travel') return move.type === 'go' && Number.isInteger(move.steps) && move.steps >= 0 && move.steps <= rulesOf(state).travel ? move.steps ? walk(state, seat, move.steps) : manage(state) : null;
  if (phase === 'roll') {
    if (move.type === 'roll') return roll(state, seat);
    if (move.type === 'bail') {
      if (state.jail[seat] === null) return null;
      const free = (next: CityState) => tell<CityEvent, CityState>({ ...next, jail: put(next.jail, seat, null) }, { type: 'jail', seat, on: false, how: move.how });
      if (move.how === 'pay') return state.cash[seat] >= rulesOf(state).jail.fine ? free(money(state, seat, 'pot', rulesOf(state).jail.fine, 'fine')) : null;
      const [used, ...passes] = state.passes[seat];
      const { opportunity } = state.decks;
      return used ? free({ ...state, passes: put(state.passes, seat, passes), decks: { ...state.decks, opportunity: { ...opportunity, gone: [...opportunity.gone, used] } } }) : null;
    }
  }
  if (move.type !== 'build' && move.type !== 'sell' && move.type !== 'loan' && move.type !== 'repay') return null;
  const { tile } = move;
  let next: CityState | null = null;
  if (move.type === 'build' && phase !== 'debt' && canBuild(state, seat, tile)) {
    const level = state.level[tile] + 1;
    next = tell<CityEvent, CityState>({ ...money(state, seat, shop(state), buildCost(state, tile, level, state.discount[seat]), 'build', tile), level: put(state.level, tile, level), discount: put(state.discount, seat, false) }, { type: 'level', tile, seat, level, up: true });
  } else if (move.type === 'sell' && canSell(state, seat, tile)) {
    const level = state.level[tile];
    next = tell<CityEvent, CityState>({ ...money(state, 'bank', seat, refundOf(state, tile, level), 'sell', tile), level: put(state.level, tile, level - 1) }, { type: 'level', tile, seat, level: level - 1, up: false });
  } else if (move.type === 'loan' && canLoan(state, seat, tile)) next = tell<CityEvent, CityState>({ ...money(state, 'bank', seat, loanOf(state, tile), 'loan', tile), loan: put(state.loan, tile, true) }, { type: 'loan', tile, seat, on: true });
  else if (move.type === 'repay' && phase !== 'debt' && canRepay(state, seat, tile)) next = tell<CityEvent, CityState>({ ...money(state, seat, 'bank', repayCost(state, tile), 'repay', tile), loan: put(state.loan, tile, false) }, { type: 'loan', tile, seat, on: false });
  if (!next) return null;
  // En cuanto junta lo que debe, se paga y la partida sigue.
  const { debt } = next;
  return debt && !shortOf(next) ? charge({ ...next, debt: null }, seat, debt.amount, debt.to, debt.why, { tile: debt.tile, steps: debt.steps }) : next;
}
/** En las clásicas se negocia en cualquier momento del turno propio; antes, sólo en Parada libre. */
export const canOffer = (state: CityState): boolean => !state.trade && state.offers < rulesOf(state).offers && (state.phase === 'market' || (rulesOf(state).classic && (state.phase === 'roll' || state.phase === 'manage')));
/** El lugar anterior en la rueda, para que «el que sigue» caiga bien al salirse uno. */
const before = (live: number[], seat: number): number => live[(live.indexOf(seat) + live.length - 1) % live.length];
function offer(state: CityState, seat: number, move: Extract<CityMove, { type: 'offer' }>): CityState | null {
  if (state.offers >= rulesOf(state).offers) return null;
  const deal: Trade = { from: seat, to: move.to, by: move.to, give: { tiles: [...move.give.tiles], cash: move.give.cash }, take: { tiles: [...move.take.tiles], cash: move.take.cash } };
  return tradeOk(state, deal) ? tell<CityEvent, CityState>({ ...state, trade: deal, offers: state.offers + 1 }, { type: 'offer', trade: deal }) : null;
}

/** Recorta el historial y pone al día el patrimonio máximo después de cada jugada. */
function record(state: CityState): CityState {
  return { ...state, trail: (state.trail ?? []).slice(-KEEP), tally: state.tally.map((item, seat) => state.out[seat] ? item : { ...item, worth: Math.max(item.worth, worthOf(state, seat)) }) };
}

/** `version`: el reglamento. Una partida nueva usa siempre el último. */
export function cityStart(seats: number, seed: number, goal = 12, version = CITY_VERSION): CityState {
  const rules = CITY_RULES[version];
  const next = seeded(seed);
  const order = shuffled(Array.from({ length: seats }, (_, seat) => seat), next);
  const pile = (deck: Deck) => ({ draw: shuffled(rules.cards.filter((item) => item.deck === deck).map(({ id }) => id), next), gone: [] });
  const all = <T>(value: T): T[] => Array.from({ length: seats }, () => value);
  const tiles = <T>(value: T): T[] => rules.board.map(() => value);
  const state: CityState = {
    rules: rules.version, goal: goal || 12, seed, count: 0, draws: 0, order, at: 0, round: 1, phase: 'roll', pos: all(START), cash: all(rules.cash), out: all(null), jail: all(null), passes: all([]), discount: all(false), slump: all(false),
    owner: tiles(null), level: tiles(0), loan: tiles(false), pot: 0, dice: null, card: null, decks: { opportunity: pile('opportunity'), event: pile('event') }, auction: null, trade: null, offers: 0, debt: null,
    tally: all({ bought: 0, worth: rules.cash, trades: 0, pots: 0 }), result: null,
  };
  return record(tell<CityEvent, CityState>(state, { type: 'open', order }, { type: 'turn', seat: order[0], round: 1 }));
}

export const city: Engine<CityState, CityMove> = {
  start: (seats, seed, goal) => cityStart(seats, seed, goal),
  turn: cityTurn,
  moves(state) {
    const seat = cityTurn(state);
    if (seat < 0) return [];
    const { phase } = state;
    if (phase === 'auction') return state.cash[seat] >= minBid(state) ? [{ type: 'bid', amount: minBid(state) }, { type: 'drop' }] : [{ type: 'drop' }];
    if (state.trade) return [...(tradeOk(state, state.trade) ? [{ type: 'agree' } as const] : []), { type: 'refuse' }];
    if (phase === 'buy') return [{ type: 'buy' }, { type: 'pass' }];
    if (phase === 'travel') return Array.from({ length: rulesOf(state).travel + 1 }, (_, steps) => ({ type: 'go' as const, steps }));
    const mine = citiesOf(state, seat);
    const estate: CityMove[] = mine.flatMap((tile): CityMove[] => [...(phase !== 'debt' && canBuild(state, seat, tile) ? [{ type: 'build', tile } as const] : []), ...(canSell(state, seat, tile) ? [{ type: 'sell', tile } as const] : []), ...(canLoan(state, seat, tile) ? [{ type: 'loan', tile } as const] : []), ...(phase !== 'debt' && canRepay(state, seat, tile) ? [{ type: 'repay', tile } as const] : [])]);
    if (phase === 'debt') return estate;
    if (phase !== 'roll') return [{ type: 'end' }, ...estate];
    return [{ type: 'roll' }, ...(state.jail[seat] !== null ? [...(state.cash[seat] >= rulesOf(state).jail.fine ? [{ type: 'bail', how: 'pay' } as const] : []), ...(state.passes[seat].length ? [{ type: 'bail', how: 'card' } as const] : [])] : []), ...estate];
  },
  play(state, seat, move) {
    if (!Number.isInteger(seat) || seat < 0 || seat >= state.cash.length) return null;
    const next = act(state, seat, move);
    return next && record({ ...next, count: state.count + 1, since: state.told ?? 0 });
  },
  end: (state) => state.result,
  /** El azar que viene y el orden de los mazos no salen del servidor; todo lo demás está a la vista en la mesa. */
  view: (state) => ({ ...state, seed: 0, draws: 0, decks: { opportunity: { draw: state.decks.opportunity.draw.map(() => ''), gone: state.decks.opportunity.gone }, event: { draw: state.decks.event.draw.map(() => ''), gone: state.decks.event.gone } } }),
  bot: cityBot,
};
/** Lo que se hace por quien no contesta: nunca gasta ni acepta nada en su nombre. */
export function cityIdle(state: CityState): CityMove {
  const seat = cityTurn(state);
  if (state.trade) return { type: 'refuse' };
  if (state.phase === 'roll') return { type: 'roll' };
  if (state.phase === 'buy') return { type: 'pass' };
  if (state.phase === 'auction') return { type: 'drop' };
  if (state.phase === 'travel') return { type: 'go', steps: 0 };
  if (state.phase === 'debt') return raise(state, seat);
  return { type: 'end' };
}
/** Cómo juntar dinero perdiendo lo menos posible: primero financiar lo que no completa distrito, luego vender mejoras. */
export function raise(state: CityState, seat: number): CityMove {
  const mine = citiesOf(state, seat);
  const plain = mine.filter((tile) => canLoan(state, seat, tile)).sort((a, b) => Number(fullDistrict(state, a)) - Number(fullDistrict(state, b)) || loanOf(state, a) - loanOf(state, b));
  if (plain.length) return { type: 'loan', tile: plain[0] };
  return { type: 'sell', tile: mine.filter((tile) => canSell(state, seat, tile)).sort((a, b) => state.level[a] - state.level[b] || rentOf(state, a) - rentOf(state, b))[0] };
}
