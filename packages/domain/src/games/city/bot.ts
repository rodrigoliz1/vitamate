import type { Skill } from '../core.js';
import { CITY_OPEN } from './rules.js';
import { baseRent, buildCost, canBuild, canOffer, canRepay, citiesOf, cityTurn, districtTiles, equityOf, minBid, raise, rentOf, repayCost, rulesOf, seatOf, tileAt, tradeOk, worthOf, type CityMove, type CityState, type Side } from './engine.js';

/**
 * Los bots ven lo mismo que cualquiera en la mesa: ni los dados que vienen ni el orden de los mazos.
 * Fácil juega con cautela y a ojo; Medio cuida su efectivo y sus grupos; Difícil además pesa el riesgo de renta y no regala ventajas.
 */
/** Rondas que cree que faltan: sin límite no se sabe, así que cuenta con las de una partida normal. */
const ahead = (state: CityState): number => state.goal === CITY_OPEN ? 30 : state.goal - state.round;
const priceOf = (state: CityState, tile: number) => { const found = tileAt(state, tile); return found.kind === 'city' ? found.price : 0; };

/** Cuánto vale una ciudad para ese lugar: su precio, más lo que gana si junta distrito. */
function valueFor(state: CityState, seat: number, tile: number, level: Skill): number {
  const price = priceOf(state, tile);
  if (level === 1) return price;
  const others = districtTiles(state, tile).filter((item) => item !== tile);
  const mine = others.filter((item) => state.owner[item] === seat).length;
  const left = state.goal === CITY_OPEN ? 1 : 1 - (state.round - 1) / state.goal;
  const { classic } = rulesOf(state);
  // En las clásicas sólo se construye con el color completo: la que lo completa vale mucho más.
  let value = price * (1 + left * (classic ? mine === others.length ? 1 : .35 * mine / others.length : .1 * Math.min(2, mine) + (mine === others.length ? .3 : 0)));
  // Estorbar a quien está por completar también vale.
  if (level === 3 && others.some((item) => { const rival = state.owner[item]; return rival !== null && rival !== seat && others.filter((other) => state.owner[other] === rival).length >= others.length - 1; })) value += price * (classic ? .4 : .15) * left;
  return value;
}
/** Efectivo que conviene no tocar. */
function reserve(state: CityState, seat: number, level: Skill): number {
  if (level === 1) return 350;
  const rents = state.owner.flatMap((owner, tile) => owner !== null && owner !== seat ? [rentOf(state, tile)] : []).sort((a, b) => b - a);
  if (level === 2) return 150 + (rents[0] ?? 0) * .4;
  // El riesgo real: la renta que de verdad puede tocarle en la próxima tirada.
  const risk = state.owner.reduce<number>((sum, owner, tile) => { const steps = (tile - state.pos[seat] + 28) % 28; return owner !== null && owner !== seat && steps >= 2 && steps <= 12 ? sum + rentOf(state, tile) * (6 - Math.abs(7 - steps)) / 36 : sum; }, 0);
  // Una ciudad conserva su valor y se puede financiar perdiendo muy poco: guardar de más es dejar de cobrar renta.
  return Math.min(rulesOf(state).classic ? 550 : 400, 30 + risk * 1.1);
}
const sideValue = (state: CityState, seat: number, side: Side, level: Skill) => side.cash + side.tiles.reduce((sum, tile) => sum + valueFor(state, seat, tile, level) + equityOf(state, tile) - priceOf(state, tile), 0);
/** Ganancia de un trato para ese lugar. Difícil descuenta parte de lo que gana la otra persona. */
function gain(state: CityState, seat: number, gets: Side, gives: Side, other: number, level: Skill): number {
  const mine = sideValue(state, seat, gets, level) - sideValue(state, seat, gives, level);
  return level === 3 ? mine - Math.max(0, sideValue(state, other, gives, 2) - sideValue(state, other, gets, 2)) * .35 : mine;
}

/** Cuántas veces caerá alguien ahí de aquí al final: cada turno ajeno cae en una de las 28 casillas. Medio es más optimista de la cuenta. */
const visits = (state: CityState, level: Skill) => ahead(state) * (state.out.filter((why) => !why).length - 1) / (level === 3 ? 28 : 15);
function bestBuild(state: CityState, seat: number, level: Skill): number | null {
  const keep = reserve(state, seat, level);
  const options = citiesOf(state, seat).filter((tile) => canBuild(state, seat, tile)).flatMap((tile) => {
    const cost = buildCost(state, tile, state.level[tile] + 1, state.discount[seat]);
    if (state.cash[seat] - cost < keep) return [];
    // Lo construido vale la mitad al final: sólo conviene si quedan vueltas para cobrarlo.
    const profit = (rentOf(state, tile, state.level[tile] + 1) - rentOf(state, tile)) * visits(state, level) - cost + buildCost(state, tile, state.level[tile] + 1) * .5;
    return level === 1 || profit > 0 ? [{ tile, score: level === 1 ? -cost : profit / cost }] : [];
  });
  return options.sort((a, b) => b.score - a.score)[0]?.tile ?? null;
}

/** Un trato que esa persona ya le rechazó hace poco no se repite. */
const refused = (state: CityState, seat: number, tile: number) => (state.trail ?? []).some((event) => event.type === 'answer' && !event.yes && event.trade.from === seat && event.trade.take.tiles.includes(tile));
/** Busca una ciudad ajena que le junte distrito y propone algo que la otra persona podría aceptar. */
function proposal(state: CityState, seat: number, level: Skill): CityMove | null {
  let best: { move: CityMove; score: number } | null = null;
  const free = state.cash[seat] - reserve(state, seat, level);
  // Sin límite de rondas y con los colores repartidos, el dinero sobra y nadie cede: paga de más por completar un color.
  const eager = state.goal === CITY_OPEN && state.round > 40;
  state.owner.forEach((owner, tile) => {
    if (owner === null || owner === seat || state.out[owner]) return;
    if (!districtTiles(state, tile).some((item) => state.owner[item] === seat)) return;
    if (rulesOf(state).classic && refused(state, seat, tile)) return;
    const wants = sideValue(state, owner, { tiles: [tile], cash: 0 }, 2);
    const swaps = [[], ...citiesOf(state, seat).filter((item) => !eager && !state.level[item] && (rulesOf(state).classic ? !districtTiles(state, item).includes(tile) && !districtTiles(state, item).every((other) => state.owner[other] === seat) : !districtTiles(state, item).some((other) => other !== item && state.owner[other] === seat))).map((item) => [item])];
    for (const tiles of swaps) {
      const given = sideValue(state, owner, { tiles, cash: 0 }, 2);
      const cash = Math.ceil((wants * (eager ? 1.6 : 1.12) - given) / 10) * 10;
      const give: Side = { tiles, cash: Math.max(0, cash) };
      const take: Side = { tiles: [tile], cash: cash < 0 ? Math.min(Math.max(0, state.cash[owner]), -cash) : 0 };
      if (give.cash > free || !tradeOk(state, { from: seat, to: owner, give, take })) continue;
      const score = gain(state, seat, take, give, owner, level) + (eager ? priceOf(state, tile) * 2 : 0);
      if (score > 15 && score > (best?.score ?? 0)) best = { move: { type: 'offer', to: owner, give, take }, score };
    }
  });
  return (best as { move: CityMove } | null)?.move ?? null;
}

export function cityBot(state: CityState, level: Skill, random: () => number): CityMove {
  const seat = cityTurn(state);
  const cash = state.cash[seat];
  const { phase } = state;

  if (phase === 'debt') return raise(state, seat);
  if (phase === 'auction') {
    const { tile } = state.auction!;
    const need = minBid(state);
    const top = Math.min(cash - reserve(state, seat, level) * (level === 1 ? 1 : .7), valueFor(state, seat, tile, level) * (level === 1 ? .7 : level === 2 ? .92 : 1) + (level === 3 ? rentOf(state, tile, 0) * visits(state, 3) : 0));
    if (need > top) return { type: 'drop' };
    // No siempre el mínimo: así no se adivina hasta dónde llega.
    const jump = Math.floor(random() * (level === 1 ? 2 : 4)) * 10;
    return { type: 'bid', amount: Math.max(need, Math.min(need + jump, Math.floor(top))) };
  }
  if (state.trade) {
    const { from, give, take } = state.trade;
    const score = gain(state, seat, give, take, from, level);
    const left = cash - take.cash;
    if (left >= Math.min(cash, 100) && score >= (level === 1 ? priceOf(state, take.tiles[0] ?? 0) * .05 : 0) && tradeOk(state, state.trade)) return { type: 'agree' };
    // Contraoferta: lo mismo, pidiendo lo que falta para que convenga.
    const ask = Math.ceil((-score + 20) / 10) * 10;
    if (level > 1 && take.tiles.length && ask > 0 && ask <= 250 && state.offers < rulesOf(state).offers - 1) {
      const counter = { type: 'offer' as const, to: from, give: take, take: { tiles: give.tiles, cash: give.cash + ask } };
      if (tradeOk(state, { from: seat, to: from, give: counter.give, take: counter.take })) return counter;
    }
    return { type: 'refuse' };
  }
  if (phase === 'buy') {
    const tile = state.pos[seat];
    const price = priceOf(state, tile);
    if (level === 1) return (cash - price >= 300 && random() < .7) || random() < .15 ? { type: 'buy' } : { type: 'pass' };
    const keen = valueFor(state, seat, tile, level) / price;
    return cash - price >= reserve(state, seat, level) * (keen > 1.15 ? .35 : .7) ? { type: 'buy' } : { type: 'pass' };
  }
  if (phase === 'travel') {
    const score = (steps: number): number => {
      const tile = (state.pos[seat] + steps) % 28;
      const owner = state.owner[tile];
      if (!steps || owner === seat) return 0;
      if (owner !== null) return -rentOf(state, tile);
      const price = priceOf(state, tile);
      return price && cash - price >= reserve(state, seat, level) * .7 ? valueFor(state, seat, tile, level) - price + baseRent(rulesOf(state), price) * ahead(state) * .3 : -5;
    };
    if (level === 1) return { type: 'go', steps: Math.floor(random() * 4) };
    return { type: 'go', steps: [0, 1, 2, 3].sort((a, b) => score(b) - score(a))[0] };
  }
  // En las clásicas se puede negociar cada turno: propone de vez en cuando, para no cansar.
  // Sin límite de rondas, Fácil también propone cuando la partida se alarga: si nadie junta un color, no se acabaría nunca.
  const late = level === 1 && state.goal === CITY_OPEN && state.round > 12;
  if (canOffer(state) && (level > 1 || late) && state.offers === 0 && (phase === 'market' || (phase === 'manage' && random() < .4))) { const next = proposal(state, seat, late ? 2 : level); if (next) return next; }
  if (phase === 'roll' && state.jail[seat] !== null) {
    const threat = state.owner.reduce<number>((sum, owner, tile) => owner !== null && owner !== seat ? sum + rentOf(state, tile) : sum, 0);
    // Al final, con el tablero caro, conviene quedarse; al principio, salir a comprar.
    const go = level === 1 ? random() < .4 : state.owner.some((owner, tile) => owner === null && priceOf(state, tile)) && threat < 1_100;
    if (go && state.passes[seat].length) return { type: 'bail', how: 'card' };
    if (go && cash >= rulesOf(state).jail.fine + reserve(state, seat, level) * .6) return { type: 'bail', how: 'pay' };
    return { type: 'roll' };
  }
  if ((phase === 'manage' || phase === 'market') && seat === seatOf(state)) {
    const debts = citiesOf(state, seat).filter((tile) => canRepay(state, seat, tile) && cash - repayCost(state, tile) >= reserve(state, seat, level) * 1.1).sort((a, b) => priceOf(state, b) - priceOf(state, a));
    if (debts.length) return { type: 'repay', tile: debts[0] };
    if (level > 1 || random() < .4) { const tile = bestBuild(state, seat, level); if (tile !== null) return { type: 'build', tile }; }
    return { type: 'end' };
  }
  return { type: 'roll' };
}
/** Orden de la tabla: primero quienes siguen, por patrimonio; después, quienes ya salieron. */
export const cityRanking = (state: CityState): number[] => state.cash.map((_, seat) => seat).sort((a, b) => Number(Boolean(state.out[a])) - Number(Boolean(state.out[b])) || worthOf(state, b) - worthOf(state, a));
