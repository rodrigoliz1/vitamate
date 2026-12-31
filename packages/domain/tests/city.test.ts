import assert from 'node:assert/strict';
import test from 'node:test';
import { baseRent, buildCost, canBuild, cardOf, city, CITY_RULES, CITY_TOKENS, cityIdle, cityRanking, citiesOf, cityStart, cityTurn, engineOf, equityOf, endFor, liquidOf, loanOf, minBid, rentOf, repayCost, replay, seatTokens, seeded, worthOf, type AnyMove, type CityEvent, type CityMove, type CityState, type Skill } from '../src/games/index.js';

// El primer reglamento: las partidas que empezaron con él terminan con él. El clásico se prueba en `cityClassic.test.ts`.
const rules = CITY_RULES[1];
const start = (seats = 3, seed = 5, goal = 12) => cityStart(seats, seed, goal, 1);
const patch = (state: CityState, change: Partial<CityState>): CityState => ({ ...state, ...change });
const play = (state: CityState, seat: number, move: CityMove): CityState => { const next = city.play(state, seat, move); assert.ok(next, `no se pudo ${JSON.stringify(move)} en ${state.phase}`); return next; };
const put = <T>(list: T[], index: number, value: T) => list.map((item, at) => at === index ? value : item);
/** Coloca a quien tiene el turno a `steps` de una casilla y busca unos dados que lo lleven ahí. */
function landOn(state: CityState, tile: number): CityState {
  const seat = cityTurn(state);
  for (let draws = 0; draws < 400; draws += 1) {
    const from = patch(state, { draws });
    const probe = city.play(patch(from, { pos: put(from.pos, seat, 0), jail: put(from.jail, seat, null) }), seat, { type: 'roll' })!;
    const sum = probe.dice![0] + probe.dice![1];
    if (!tile || sum <= tile) { const at = (tile - sum + 28) % 28; return play(patch(from, { pos: put(from.pos, seat, at) }), seat, { type: 'roll' }); }
  }
  throw new Error('sin dados');
}
const owns = (state: CityState, seat: number, tiles: number[]) => patch(state, { owner: state.owner.map((owner, tile) => tiles.includes(tile) ? seat : owner) });
const cashIn = (state: CityState) => state.cash.reduce((sum, value) => sum + value, 0) + state.pot;
/** Lo que entró menos lo que salió del sistema según los renglones: tiene que coincidir con lo que hay en la mesa. */
const flows = (trail: CityEvent[]) => trail.reduce((sum, event) => event.type === 'money' ? sum + (event.from === 'bank' ? event.amount : 0) - (event.to === 'bank' ? event.amount : 0) : sum, 0);

test('el tablero tiene 28 casillas, en su orden y con sus valores', () => {
  const { board } = rules;
  assert.equal(board.length, 28);
  const kinds = (kind: string) => board.flatMap((tile, index) => tile.kind === kind ? [index] : []);
  assert.equal(kinds('city').length, 19);
  assert.deepEqual([kinds('event'), kinds('tax'), kinds('start'), kinds('free'), kinds('jail'), kinds('travel')], [[3, 11, 25], [6, 18], [0], [7], [14], [21]]);
  assert.deepEqual(board.map((tile) => tile.kind === 'city' ? tile.price : tile.kind === 'tax' ? -tile.amount : 0), [0, 100, 120, 0, 140, 160, -100, 0, 180, 200, 220, 0, 240, 260, 0, 280, 300, 320, -150, 340, 360, 0, 380, 400, 450, 0, 480, 500]);
  assert.equal(new Set(board.flatMap((tile) => tile.kind === 'city' ? [tile.name] : [])).size, 19);
  assert.deepEqual([1, 2, 3, 4].map((district) => board.filter((tile) => tile.kind === 'city' && tile.district === district).length), [4, 5, 5, 5]);
});
test('hay 24 cartas, 12 por mazo, y cada casilla de evento usa el suyo', () => {
  assert.deepEqual([rules.cards.length, rules.cards.filter(({ deck }) => deck === 'event').length, new Set(rules.cards.map(({ id }) => id)).size], [24, 12, 24]);
  assert.deepEqual([3, 11, 25].map((tile) => { const found = rules.board[tile]; return found.kind === 'event' && found.deck; }), ['event', 'opportunity', 'event']);
});
test('se empieza con $2,000, en Inicio, sin cobrar y con el botín en cero', () => {
  for (const seats of [2, 3, 4]) {
    const state = start(seats, seats * 11);
    assert.deepEqual([state.cash, state.pos, state.pot, state.owner.filter((owner) => owner !== null)], [Array(seats).fill(2000), Array(seats).fill(0), 0, []]);
    assert.deepEqual([...state.order].sort(), Array.from({ length: seats }, (_, seat) => seat));
  }
  assert.ok(new Set(Array.from({ length: 20 }, (_, seed) => start(4, seed).order.join())).size > 5, 'el orden se sortea');
});
test('los dados los tira el motor: van de 1 a 6, se repiten con la misma semilla y no se tiran dos veces', () => {
  const state = start();
  const seat = cityTurn(state);
  const next = play(state, seat, { type: 'roll' });
  assert.deepEqual(next.dice, play(state, seat, { type: 'roll' }).dice);
  assert.ok(next.dice!.every((face) => face >= 1 && face <= 6));
  if (cityTurn(next) === seat) assert.equal(city.play(next, seat, { type: 'roll' }), null);
  assert.equal(city.play(state, (seat + 1) % 3, { type: 'roll' }), null, 'nadie tira por otro');
  const seen = new Set<string>();
  for (let draws = 0; draws < 600; draws += 1) seen.add(play(patch(state, { draws }), seat, { type: 'roll' }).dice!.join());
  assert.equal(seen.size, 36);
});
test('pasar o caer en Inicio da $200 una sola vez', () => {
  const state = start();
  const seat = cityTurn(state);
  const near = patch(state, { pos: put(state.pos, seat, 27) });
  const next = play(near, seat, { type: 'roll' });
  assert.equal(next.pos[seat], (27 + next.dice![0] + next.dice![1]) % 28);
  assert.equal(next.trail!.filter((event) => event.type === 'money' && event.why === 'start').length, 1);
  assert.equal(landOn(state, 0).trail!.filter((event) => event.type === 'money' && event.why === 'start').length, 1);
});
test('comprar descuenta el precio y da la ciudad; sin dinero no se ofrece', () => {
  const state = landOn(start(), 9);
  const seat = cityTurn(state);
  assert.equal(state.phase, 'buy');
  const bought = play(state, seat, { type: 'buy' });
  assert.deepEqual([bought.cash[seat], bought.owner[9], bought.phase, bought.pot], [1800, seat, 'manage', 0]);
  const poor = start();
  assert.notEqual(landOn(patch(poor, { cash: put(poor.cash, cityTurn(poor), 50) }), 9).phase, 'buy');
});
test('la subasta empieza a la mitad, sube de $10 en $10 y entrega a quien más ofreció', () => {
  let state = landOn(start(), 10);
  const seat = cityTurn(state);
  state = play(state, seat, { type: 'pass' });
  assert.deepEqual([state.phase, minBid(state)], ['auction', 110]);
  const first = cityTurn(state);
  assert.notEqual(first, seat, 'quien la rechazó contesta al final');
  assert.equal(city.play(state, first, { type: 'bid', amount: 109 }), null);
  assert.equal(city.play(state, first, { type: 'bid', amount: 5000 }), null);
  state = play(state, first, { type: 'bid', amount: 110 });
  const second = cityTurn(state);
  assert.equal(city.play(state, second, { type: 'bid', amount: 115 }), null);
  state = play(state, second, { type: 'bid', amount: 150 });
  state = play(state, cityTurn(state), { type: 'drop' });
  state = play(state, first, { type: 'drop' });
  assert.deepEqual([state.owner[10], state.cash[second], state.auction], [second, 1850, null]);
  assert.equal(state.cash.reduce((sum, cash) => sum + cash, 0), 5850);
  // Si nadie ofrece, sigue libre.
  let none = play(landOn(start(), 10), seat, { type: 'pass' });
  for (let turn = 0; turn < 3; turn += 1) none = play(none, cityTurn(none), { type: 'drop' });
  assert.deepEqual([none.owner[10], cashIn(none)], [null, 6000]);
});
test('la renta es 12% al múltiplo de $5, va directo a quien es dueño y no al botín', () => {
  assert.deepEqual([100, 120, 220, 450, 500].map((price) => baseRent(rules, price)), [10, 15, 25, 55, 60]);
  const blank = start();
  const seat = cityTurn(blank);
  const owner = (seat + 1) % 3;
  const paid = landOn(owns(blank, owner, [23]), 23);
  assert.deepEqual([paid.cash[seat], paid.cash[owner], paid.pot], [2000 - 50, 2050, 0]);
  const state = owns(blank, owner, [1, 2, 4, 5]);
  assert.equal(rentOf(state, 2), 19, 'distrito completo: 25% más sin construir');
  assert.deepEqual([1, 2, 3].map((level) => rentOf(patch(state, { level: put(state.level, 2, level) }), 2)), [30, 53, 75]);
  assert.equal(rentOf(patch(state, { loan: put(state.loan, 2, true) }), 2), 0, 'financiada no cobra');
});
test('construir pide dos ciudades del distrito, va por niveles y no se puede con financiamiento', () => {
  const blank = start();
  const seat = cityTurn(blank);
  assert.equal(city.play(owns(blank, seat, [22]), seat, { type: 'build', tile: 22 }), null);
  let state = owns(blank, seat, [22, 24]);
  assert.equal(city.play(patch(state, { loan: put(state.loan, 24, true) }), seat, { type: 'build', tile: 24 }), null);
  const costs = [225, 338, 450];
  for (const [index, cost] of costs.entries()) {
    const before = state.cash[seat];
    state = play(state, seat, { type: 'build', tile: 24 });
    assert.deepEqual([before - state.cash[seat], state.level[24]], [cost, index + 1]);
  }
  assert.equal(city.play(patch(state, { cash: put(state.cash, seat, 9000) }), seat, { type: 'build', tile: 24 }), null, 'no hay cuarto nivel');
  assert.equal(city.play(state, seat, { type: 'loan', tile: 24 }), null, 'con mejoras no se financia');
  const cash = state.cash[seat];
  state = play(state, seat, { type: 'sell', tile: 24 });
  assert.deepEqual([state.cash[seat] - cash, state.level[24]], [225, 2]);
  const cheap = patch(owns(blank, seat, [22, 24]), { discount: put(blank.discount, seat, true) });
  const built = play(cheap, seat, { type: 'build', tile: 22 });
  assert.deepEqual([2000 - built.cash[seat], built.discount[seat], buildCost(built, 22, 1)], [143, false, 190]);
});
test('financiar da la mitad y liberar cuesta 10% más', () => {
  const blank = start();
  const seat = cityTurn(blank);
  let state = play(owns(blank, seat, [27]), seat, { type: 'loan', tile: 27 });
  assert.deepEqual([state.cash[seat], state.loan[27], loanOf(state, 27), repayCost(state, 27)], [2250, true, 250, 275]);
  assert.equal(city.play(state, seat, { type: 'loan', tile: 27 }), null);
  assert.equal(worthOf(state, seat), 2250 + 500 - 275);
  state = play(state, seat, { type: 'repay', tile: 27 });
  assert.deepEqual([state.cash[seat], state.loan[27]], [1975, false]);
});
test('los impuestos llenan el botín; caer exacto en Parada libre se lo lleva y lo deja en cero', () => {
  let state = landOn(start(), 6);
  assert.equal(state.pot, 100);
  const seat = cityTurn(state);
  state = landOn(state, 7);
  assert.deepEqual([state.pot, state.cash[seat], state.phase, state.tally[seat].pots], [0, 2100, 'market', 1]);
  const empty = landOn(start(), 7);
  assert.equal(empty.trail!.some((event) => event.type === 'money'), false, 'con cero no hay cobro');
  const passing = patch(start(), { pot: 300 });
  assert.equal(landOn(passing, 9).pot, 300, 'pasar por encima no cobra');
});
test('negociar: contraoferta, retiro y trato, con las dos partes de acuerdo en lo mismo', () => {
  const blank = start();
  const seat = cityTurn(blank);
  const other = (seat + 1) % 3;
  let state = owns(owns(blank, seat, [8]), other, [9, 10]);
  state = landOn(patch(state, { level: put(state.level, 9, 2) }), 7);
  const offer = (give: number[], cash: number, take: number[], back = 0): CityMove => ({ type: 'offer', to: other, give: { tiles: give, cash }, take: { tiles: take, cash: back } });
  for (const bad of [offer([10], 0, [9]), offer([8], 99_999, [9]), offer([8], -5, [9]), offer([8, 8], 0, [9]), offer([], 0, [9]), offer([8], 0, []), { type: 'offer', to: seat, give: { tiles: [8], cash: 0 }, take: { tiles: [8], cash: 0 } } as CityMove]) assert.equal(city.play(state, seat, bad), null, JSON.stringify(bad));
  state = play(state, seat, offer([8], 50, [9]));
  assert.equal(cityTurn(state), other);
  assert.equal(city.play(state, seat, { type: 'agree' }), null, 'no se contesta a sí mismo');
  assert.equal(play(state, seat, { type: 'cancel' }).trade, null);
  state = play(state, other, { type: 'offer', to: seat, give: { tiles: [9], cash: 0 }, take: { tiles: [8], cash: 120 } });
  assert.equal(cityTurn(state), seat, 'al cambiar la oferta, contesta otra vez el otro lado');
  const done = play(state, seat, { type: 'agree' });
  assert.deepEqual([done.owner[8], done.owner[9], done.level[9], done.cash[seat], done.cash[other], done.phase], [other, seat, 2, 1880, 2120, 'market']);
  assert.deepEqual([done.tally[seat].trades, done.tally[other].trades], [1, 1]);
  assert.equal(play(play(done, seat, { type: 'end' }), seat, { type: 'end' }).phase, 'roll');
  // Hay un límite de propuestas: una visita no se vuelve eterna.
  let loop = play(state, seat, { type: 'refuse' });
  for (let index = loop.offers; index < rules.offers; index += 1) loop = play(play(loop, seat, offer([8], 10, [9])), other, { type: 'refuse' });
  assert.equal(city.play(loop, seat, offer([8], 10, [9])), null);
});
test('la cárcel: de visita no pasa nada; detenido paga, usa su carta o saca dobles, y al segundo intento sale pagando', () => {
  const visit = landOn(start(), 14);
  assert.deepEqual(visit.jail, [null, null, null]);
  const blank = start();
  const seat = cityTurn(blank);
  const held = patch(blank, { pos: put(blank.pos, seat, 14), jail: put(blank.jail, seat, 0) });
  const paid = play(held, seat, { type: 'bail', how: 'pay' });
  assert.deepEqual([paid.cash[seat], paid.pot, paid.jail[seat], paid.phase], [1900, 100, null, 'roll']);
  assert.equal(city.play(held, seat, { type: 'bail', how: 'card' }), null);
  const card = play(patch(held, { passes: put(held.passes, seat, ['o10']) }), seat, { type: 'bail', how: 'card' });
  assert.deepEqual([card.cash[seat], card.passes[seat], card.decks.opportunity.gone], [2000, [], ['o10']]);
  assert.equal(canBuild(owns(held, seat, [22, 23]), seat, 22), false, 'detenido no construye');
  const kinds = new Set<string>();
  for (let draws = 0; draws < 60; draws += 1) {
    const one = play(patch(held, { draws }), seat, { type: 'roll' });
    if (one.dice![0] === one.dice![1]) { kinds.add('doble'); assert.equal(one.jail[seat], null); assert.equal(one.pot, one.trail!.some((event) => event.type === 'money' && event.to === 'pot') ? one.pot : 0); }
    else { kinds.add('no'); assert.deepEqual([one.jail[seat], one.pos[seat], one.cash[seat]], [1, 14, 2000]); assert.notEqual(cityTurn(one), seat); }
    const two = play(patch(held, { draws, jail: put(held.jail, seat, 1) }), seat, { type: 'roll' });
    assert.equal(two.jail[seat], null);
    if (two.dice![0] !== two.dice![1]) { assert.ok(two.trail!.some((event) => event.type === 'money' && event.why === 'fine' && event.to === 'pot' && event.amount === 100)); assert.notEqual(two.pos[seat], 14); }
  }
  assert.equal(kinds.size, 2);
});
test('Viaje global: quedarse o avanzar hasta tres, y se paga lo que toque', () => {
  const blank = start();
  const seat = cityTurn(blank);
  const other = (seat + 1) % 3;
  const state = landOn(owns(blank, other, [24]), 21);
  assert.equal(state.phase, 'travel');
  assert.equal(city.play(state, seat, { type: 'go', steps: 4 }), null);
  assert.notEqual(cityTurn(play(state, seat, { type: 'go', steps: 0 })), seat);
  assert.equal(play(state, seat, { type: 'go', steps: 1 }).phase, 'buy');
  assert.equal(play(state, seat, { type: 'go', steps: 3 }).cash[other], 2055);
});
test('cada carta hace una sola vez lo que dice, y el mazo se vuelve a barajar', () => {
  const blank = start();
  const seat = cityTurn(blank);
  const other = (seat + 1) % 3;
  const draw = (id: string, change: Partial<CityState> = {}) => {
    const deck = cardOf(id)!.deck;
    const state = patch({ ...owns(blank, seat, [1, 2, 22]), ...change }, { decks: { ...blank.decks, [deck]: { draw: [id], gone: [] } } });
    return landOn(state, deck === 'event' ? 3 : 11);
  };
  const cash = (id: string, change?: Partial<CityState>) => draw(id, change).cash[seat] - 2000;
  assert.deepEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'o8', 'e8', 'e12'].map((id) => cash(id)), [100, 150, 80, 60, 110, 90, 120, 50, 120, 75]);
  assert.deepEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6'].map((id) => { const next = draw(id); assert.equal(next.pot, 2000 - next.cash[seat]); return next.pot; }), [50, 100, 60, 40, 30, 80]);
  assert.equal(cash('o11'), 90);
  assert.equal(cash('o11', { owner: blank.owner.map((_, tile) => rules.board[tile].kind === 'city' ? seat : null) }), 150);
  const levels = blank.level.map((_, tile) => tile === 1 ? 3 : tile === 22 ? 1 : 0);
  assert.equal(draw('e10', { level: levels }).pot, 80);
  assert.equal(draw('e10', { level: blank.level.map((_, tile) => [1, 2, 22].includes(tile) ? 3 : 0) }).pot, 120);
  assert.equal(draw('o9').discount[seat], true);
  const kept = draw('o10');
  assert.deepEqual([kept.passes[seat], kept.decks.opportunity], [['o10'], { draw: [], gone: [] }]);
  assert.deepEqual([draw('o12').pos[seat], draw('o12').phase], [13, 'buy']);
  assert.equal(draw('e11').pos[seat], 4);
  const jailed = draw('e9');
  assert.deepEqual([jailed.pos[seat], jailed.jail[seat], jailed.cash[seat]], [14, 0, 2000]);
  // Recesión: sólo la siguiente renta de esa persona baja a la mitad.
  let slump = patch(owns(blank, other, [24]), { slump: put(blank.slump, other, true) });
  slump = landOn(slump, 24);
  assert.deepEqual([slump.cash[other], slump.slump[other]], [2028, false]);
  const empty = patch(blank, { decks: { ...blank.decks, event: { draw: [], gone: ['e8', 'e12', 'e5'] } } });
  const again = landOn(empty, 3);
  assert.deepEqual([again.decks.event.draw.length, again.decks.event.gone.length], [2, 1]);
});
test('quien no completa entra en liquidación; al juntarlo, paga solo y sigue', () => {
  const blank = start();
  const seat = cityTurn(blank);
  const other = (seat + 1) % 3;
  let state = owns(owns(blank, seat, [1, 22]), other, [27]);
  state = patch(state, { cash: put(state.cash, seat, 20), level: put(state.level, 27, 2) });
  state = landOn(state, 27);
  assert.deepEqual([state.phase, state.debt?.amount, cityTurn(state)], ['debt', 210, seat]);
  assert.equal(city.play(state, seat, { type: 'end' }), null);
  state = play(state, seat, { type: 'loan', tile: 22 });
  assert.deepEqual([state.debt, state.phase, state.cash[seat], state.cash[other]], [null, 'manage', 0, 2210]);
});
test('la quiebra: el acreedor cobra lo que hubo, nunca más que la deuda, y las ciudades quedan libres', () => {
  const blank = start();
  const seat = cityTurn(blank);
  const other = (seat + 1) % 3;
  let state = owns(owns(blank, seat, [1, 2]), other, [27]);
  state = patch(state, { cash: put(state.cash, seat, 20), level: state.level.map((_, tile) => tile === 27 ? 3 : tile === 1 ? 1 : 0), passes: put(state.passes, seat, ['o10']) });
  const had = liquidOf(state, seat);
  const next = landOn(state, 27);
  assert.deepEqual([next.out[seat], next.cash[seat], next.cash[other], citiesOf(next, seat), next.level[1], next.passes[seat]], ['broke', 0, 2000 + had, [], 0, []]);
  assert.ok(had < rentOf(state, 27));
  assert.notEqual(cityTurn(next), seat);
  assert.equal(endFor('city', next, seat)?.reason, 'broke');
  assert.equal(endFor('city', next, other), null);
  // Con el sistema, lo recuperado va al botín.
  const tax = landOn(patch(blank, { cash: put(blank.cash, seat, 40) }), 18);
  assert.deepEqual([tax.out[seat], tax.pot], ['broke', 40]);
  // Y si sólo queda una persona, gana de inmediato.
  const two = start(2, 9);
  const loser = cityTurn(two);
  const won = landOn(patch(two, { cash: put(two.cash, loser, 5) }), 6);
  assert.deepEqual([won.result?.winners, won.result?.reason], [[1 - loser], 'last']);
});
test('rendirse o salir por inactividad libera todo, en cualquier momento de la partida', () => {
  for (const why of ['quit', 'idle'] as const) {
    const state = owns(start(), 1, [22, 23]);
    const next = play(state, 1, { type: 'quit', why });
    assert.deepEqual([next.out[1], next.cash[1], citiesOf(next, 1).length], [why, 0, 0]);
    assert.equal(city.play(next, 1, { type: 'roll' }), null);
    assert.ok(next.out[cityTurn(next)] === null);
  }
  // A media subasta, yendo ganando.
  let auction = play(landOn(start(), 10), cityTurn(landOn(start(), 10)), { type: 'pass' });
  const leader = cityTurn(auction);
  auction = play(auction, leader, { type: 'bid', amount: 200 });
  const reopened = play(auction, leader, { type: 'quit' });
  assert.deepEqual([reopened.auction?.leader, reopened.auction?.bid], [null, 110]);
});
test('gana el mayor patrimonio; los empates se resuelven en orden y, si persisten, se comparten', () => {
  const last = (change: (state: CityState) => CityState) => { let state = change(patch(start(2, 3), { round: 12 })); state = patch(state, { at: 1, phase: 'manage' }); return play(state, state.order[1], { type: 'end' }).result!; };
  assert.deepEqual(last((state) => state).winners, [0, 1]);
  assert.deepEqual(last((state) => patch(state, { cash: [1900, 2001] })).winners, [1]);
  // Mismo patrimonio: primero quien tiene más efectivo.
  assert.deepEqual(last((state) => patch(owns(state, 0, [1]), { cash: [1900, 2000] })).winners, [1]);
  assert.equal(last((state) => state).reason, 'score');
});
test('el teléfono no recibe la semilla ni el orden de los mazos, y los bots deciden sin verlos', () => {
  for (let seed = 1; seed <= 25; seed += 1) {
    let state = start(4, seed, 12);
    const random = seeded(seed);
    while (city.turn(state) >= 0) {
      const seat = city.turn(state);
      const seen = city.view(state, seat);
      assert.deepEqual([seen.seed, seen.draws, seen.decks.event.draw.join('')], [0, 0, '']);
      const level = (1 + seat % 3) as Skill;
      const pick = Math.floor(random() * 1e9);
      const move = city.bot(state, level, seeded(pick));
      assert.deepEqual(city.bot(seen, level, seeded(pick)), move);
      state = play(state, seat, move);
    }
  }
});
test('el dinero nunca aparece ni se pierde, y ninguna partida se traba: jugadas al azar, salidas e inactividad', () => {
  const phases = new Set<string>();
  let broke = 0;
  for (let game = 0; game < 260; game += 1) {
    const random = seeded(game * 31 + 7);
    const seats = 2 + game % 3;
    let state = start(seats, game, game % 2 ? 24 : 12);
    // Un tercio de las mesas empieza con poco dinero y rentas altas, para provocar deudas y quiebras.
    if (game % 3 === 0) state = patch(state, { cash: state.cash.map(() => 260), owner: state.owner.map((_, tile) => rules.board[tile].kind === 'city' && tile > 14 ? 0 : null), level: state.level.map((_, tile) => rules.board[tile].kind === 'city' && tile > 14 ? 3 : 0) });
    let steps = 0;
    while (city.turn(state) >= 0) {
      assert.ok((steps += 1) < 6000, `se trabó en ${state.phase}`);
      phases.add(state.phase);
      const seat = city.turn(state);
      const options = city.moves(state);
      assert.ok(options.length, `sin jugadas en ${state.phase}`);
      const luck = random();
      const move: CityMove = luck < .004 ? { type: 'quit' } : luck < .1 ? cityIdle(state) : luck < .6 ? city.bot(state, (1 + game % 3) as Skill, random) : options[Math.floor(random() * options.length)];
      const next = play(state, seat, move);
      assert.equal(cashIn(next) - cashIn(state), flows(next.trail!.filter(({ n }) => n > (state.told ?? 0))), JSON.stringify(move));
      assert.ok(next.pot >= 0 && next.cash.every((cash) => cash >= 0 && Number.isInteger(cash)));
      next.owner.forEach((owner, tile) => { assert.ok(owner === null || !next.out[owner]); if (owner === null) assert.ok(!next.level[tile] && !next.loan[tile]); assert.ok(!(next.loan[tile] && next.level[tile])); });
      const cards = [...next.decks.event.draw, ...next.decks.event.gone, ...next.decks.opportunity.draw, ...next.decks.opportunity.gone, ...next.passes.flat()];
      assert.deepEqual([cards.length, new Set(cards).size], [24, 24]);
      state = next;
    }
    broke += state.out.filter((why) => why === 'broke').length;
    assert.ok(state.result!.winners.length >= 1);
    assert.equal(cityRanking(state).length, seats);
  }
  assert.ok(broke > 20);
  assert.deepEqual([...phases].sort(), ['auction', 'buy', 'debt', 'manage', 'market', 'roll', 'travel']);
});
test('un nivel más alto le gana al más bajo, y una partida se puede volver a jugar igual', () => {
  const wins = [0, 0];
  for (let game = 0; game < 160; game += 1) {
    let state = start(2, game * 13, 24);
    const random = seeded(game);
    const moves: Array<[number, AnyMove]> = [];
    while (city.turn(state) >= 0) { const seat = city.turn(state); const move = city.bot(state, (seat === game % 2 ? 3 : 1) as Skill, random); moves.push([seat, move]); state = play(state, seat, move); }
    for (const seat of state.result!.winners) wins[seat === game % 2 ? 1 : 0] += 1;
    if (game < 5) assert.deepEqual(replay({ game: 'city', seats: 2, seed: game * 13, goal: 24, moves, seat: 0, rules: 1 }), state.result);
  }
  assert.ok(wins[1] > wins[0] * 1.8, wins.join('-'));
  assert.equal(engineOf('city').turn(start()), cityTurn(start()));
});
test('las fichas no se repiten aunque dos elijan la misma', () => {
  assert.deepEqual(seatTokens(['paw', 'paw', null, 'otra']), ['paw', 'bolt', 'bike', 'sneaker']);
  assert.equal(CITY_TOKENS.length, 6);
  assert.equal(equityOf(owns(start(), 0, [1]), 1), 100);
});
