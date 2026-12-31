import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCost, canBuild, canLoan, canOffer, canSell, city, CITY_CREDIT, CITY_FULL, CITY_OPEN, CITY_RULES, CITY_VERSION, cityIdle, cityRanking, citiesOf, cityStart, cityTurn, districtTiles, GROUP_NAMES, rentOf, repayCost, replay, seeded, type AnyMove, type CityEvent, type CityMove, type CityState, type Skill } from '../src/index.js';

const rules = CITY_RULES[2];
const start = (seats = 3, seed = 5, goal = 12) => cityStart(seats, seed, goal);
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

/** Tira hasta que salgan (o no) dobles. */
function rollWith(state: CityState, wanted: (dice: [number, number]) => boolean): CityState {
  for (let draws = 0; draws < 600; draws += 1) { const next = play(patch(state, { draws }), cityTurn(state), { type: 'roll' }); const dice = next.trail!.filter((event) => event.type === 'dice').at(-1) as Extract<CityEvent, { type: 'dice' }>; if (wanted(dice.dice)) return next; }
  throw new Error('sin dados');
}
const same = ([a, b]: [number, number]) => a === b;
const news = (state: CityState) => state.trail!.filter(({ n }) => n > state.since!);

test('clásicas: ocho grupos de color de dos o tres ciudades, con su escritura completa', () => {
  assert.equal(CITY_VERSION, 2);
  assert.equal(city.start(2, 1).rules, 2);
  const groups = new Map<number, number[]>();
  rules.board.forEach((tile, at) => { if (tile.kind !== 'city') return; groups.set(tile.district, [...groups.get(tile.district) ?? [], at]); assert.equal(tile.rents!.length, 6); assert.ok(tile.rents!.every((rent, level) => !level || rent > tile.rents![level - 1]) && tile.house! > 0); });
  assert.equal(groups.size, 8);
  assert.equal(GROUP_NAMES.length, 9);
  for (const tiles of groups.values()) assert.ok(tiles.length === 2 || tiles.length === 3);
  // Lo mismo de siempre: lugares y precios no cambian, para que el tablero sea el que ya conocen.
  rules.board.forEach((tile, at) => { const old = CITY_RULES[1].board[at]; assert.equal(tile.kind, old.kind); if (tile.kind === 'city' && old.kind === 'city') assert.deepEqual([tile.name, tile.price], [old.name, old.price]); });
  assert.equal(rules.cards.length, 24);
});

test('clásicas: el color completo dobla la renta y abre las casas; van parejas y el hotel es la quinta', () => {
  let state = owns(start(), 0, [1]);
  const seat = cityTurn(state);
  state = patch(owns(start(), seat, [1]), { phase: 'manage', cash: [5_000, 5_000, 5_000] });
  assert.equal(rentOf(state, 1), 8);
  assert.equal(canBuild(state, seat, 1), false);
  state = owns(state, seat, [2]);
  assert.deepEqual([rentOf(state, 1), rentOf(state, 2)], [16, 20]);
  state = play(state, seat, { type: 'build', tile: 1 });
  assert.equal(state.cash[seat], 5_000 - 50);
  assert.deepEqual([rentOf(state, 1), rentOf(state, 2)], [40, 20]);
  // La segunda casa espera a que la otra ciudad tenga la suya.
  assert.equal(city.play(state, seat, { type: 'build', tile: 1 }), null);
  assert.equal(canLoan(state, seat, 2), false);
  for (const tile of [2, 1, 2, 1, 2, 1, 2, 1, 2]) state = play(state, seat, { type: 'build', tile });
  assert.deepEqual([state.level[1], state.level[2], rentOf(state, 1), rentOf(state, 2)], [5, 5, 650, 720]);
  assert.equal(canBuild(state, seat, 1), false);
  // Se venden a la mitad, también parejo.
  state = play(state, seat, { type: 'sell', tile: 1 });
  assert.equal(canSell(state, seat, 1), false);
  assert.equal(canSell(state, seat, 2), true);
  assert.equal(state.cash[seat], 5_000 - 500 + 25);
  // Una ciudad del grupo hipotecada detiene la obra.
  const loaned = patch(owns(start(), seat, [1, 2]), { phase: 'manage', loan: start().loan.map((_, tile) => tile === 2) });
  assert.equal(canBuild(loaned, seat, 1), false);
  assert.equal(repayCost(loaned, 2), 66);
  assert.equal(buildCost(loaned, 26, 1), 200);
});

test('clásicas: los dobles vuelven a tirar y al tercero seguido va a la cárcel', () => {
  const blank = start();
  const seat = cityTurn(blank);
  const mine = owns(blank, seat, blank.owner.flatMap((_, tile) => rules.board[tile].kind === 'city' ? [tile] : []));
  // Seis y seis desde la 0 cae en Roma, que es suya: no hay nada que resolver.
  const once = rollWith(mine, ([a, b]) => a === 6 && b === 6);
  assert.deepEqual([once.phase, cityTurn(once), once.doubles], ['roll', seat, 1]);
  assert.ok(news(once).some((event) => event.type === 'again' && event.seat === seat));
  const plain = rollWith(mine, ([a, b]) => a + b === 5);
  assert.deepEqual([plain.phase, plain.doubles], ['manage', 0]);
  const third = rollWith(patch(once, { doubles: 2 }), same);
  assert.deepEqual([third.pos[seat], third.jail[seat]], [14, 0]);
  assert.notEqual(cityTurn(third), seat);
  assert.ok(news(third).some((event) => event.type === 'jail' && event.on && event.how === 'triple'));
  assert.equal(third.doubles, 0);
});

test('clásicas: caer en la cárcel detiene; tres intentos de dobles y luego se paga a fuerza', () => {
  const seat = cityTurn(start());
  const inside = landOn(start(), 14);
  assert.deepEqual([inside.pos[seat], inside.jail[seat]], [14, 0]);
  assert.notEqual(cityTurn(inside), seat);
  assert.ok(news(inside).some((event) => event.type === 'jail' && event.on && event.how === 'tile'));
  const back = (state: CityState) => patch(state, { at: state.order.indexOf(seat), phase: 'roll', auction: null });
  let state = back(patch(inside, { pos: put(inside.pos, seat, 14) }));
  for (const left of [2, 1]) {
    const next = rollWith(state, (dice) => !same(dice));
    assert.deepEqual([next.jail[seat], next.pos[seat]], [3 - left, 14]);
    assert.ok(news(next).some((event) => event.type === 'stay' && event.left === left));
    state = back(next);
  }
  const forced = rollWith(state, (dice) => !same(dice));
  assert.equal(forced.jail[seat], null);
  assert.notEqual(forced.pos[seat], 14);
  assert.ok(news(forced).some((event) => event.type === 'money' && event.why === 'fine' && event.from === seat && event.amount === 100));
  // Con dobles sale gratis y avanza, pero no vuelve a tirar.
  const lucky = rollWith(state, same);
  assert.equal(lucky.jail[seat], null);
  assert.ok(!news(lucky).some((event) => event.type === 'again' || (event.type === 'money' && event.why === 'fine')));
  // Pagar antes de tirar: sale y tira normal.
  const paid = play(back(inside), seat, { type: 'bail', how: 'pay' });
  assert.deepEqual([paid.jail[seat], paid.phase, paid.cash[seat]], [null, 'roll', inside.cash[seat] - 100]);
  // Si no le alcanza al tercer intento, junta el dinero antes de moverse; si no puede, quiebra.
  const poor = rollWith(patch(owns(state, seat, [27]), { cash: put(state.cash, seat, 40) }), (dice) => !same(dice));
  assert.deepEqual([poor.phase, poor.debt?.amount, poor.pos[seat]], ['debt', 100, 14]);
  const after = play(poor, seat, { type: 'loan', tile: 27 });
  assert.notEqual(after.pos[seat], 14);
  assert.equal(rollWith(patch(state, { cash: put(state.cash, seat, 40) }), (dice) => !same(dice)).out[seat], 'broke');
});

test('clásicas: se negocia en el turno propio, no con grupos construidos, y quien cobra la quiebra se queda con todo', () => {
  const blank = start();
  const [seat, other] = blank.order;
  let state = owns(owns(blank, seat, [1]), other, [2]);
  assert.equal(canOffer(state), true);
  state = play(state, seat, { type: 'offer', to: other, give: { tiles: [], cash: 200 }, take: { tiles: [2], cash: 0 } });
  assert.equal(cityTurn(state), other);
  assert.equal(cityIdle(state).type, 'refuse');
  state = play(state, other, { type: 'agree' });
  assert.deepEqual([citiesOf(state, seat), state.phase, cityTurn(state)], [[1, 2], 'roll', seat]);
  state = play(state, seat, { type: 'build', tile: 1 });
  assert.equal(city.play(state, seat, { type: 'offer', to: other, give: { tiles: [2], cash: 0 }, take: { tiles: [], cash: 50 } }), null);
  // Debe más de lo que tiene: el acreedor recibe el efectivo y las ciudades, con su hipoteca y sin casas.
  const rich = patch(owns(owns(blank, seat, [4, 5]), other, [26, 27]), { level: blank.level.map((_, tile) => tile > 25 ? 5 : tile === 4 ? 1 : 0), cash: blank.cash.map((_, who) => who === seat ? 30 : 900) });
  const fallen = landOn(patch(rich, { loan: rich.loan }), 27);
  assert.equal(fallen.out[seat], 'broke');
  assert.deepEqual(citiesOf(fallen, other), [4, 5, 26, 27]);
  assert.deepEqual([fallen.level[4], fallen.cash[other]], [0, 900 + fallen.trail!.reduce((sum, event) => sum + (event.type === 'money' && event.to === other ? event.amount : 0), 0)]);
});

test('clásicas: el dinero nunca aparece ni se pierde, se construye parejo y ninguna partida se traba: jugadas al azar, salidas e inactividad', () => {
  const phases = new Set<string>();
  let broke = 0;
  for (let game = 0; game < 260; game += 1) {
    const random = seeded(game * 31 + 7);
    const seats = 2 + game % 3;
    let state = cityStart(seats, game, [12, 24, CITY_FULL, CITY_OPEN][game % 4 === 0 && game % 8 ? 3 : game % 3]);
    // Un tercio de las mesas empieza con poco dinero y rentas altas, para provocar deudas y quiebras.
    if (game % 4 === 0) state = patch(state, { cash: state.cash.map(() => 260), owner: state.owner.map((_, tile) => rules.board[tile].kind === 'city' && tile > 14 ? 0 : null), level: state.level.map((_, tile) => rules.board[tile].kind === 'city' && tile > 14 ? 3 : 0) });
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
      assert.ok(next.pot >= 0 && next.cash.every((cash) => cash >= (state.goal === CITY_OPEN ? -CITY_CREDIT : 0) && Number.isInteger(cash)));
      next.owner.forEach((owner, tile) => { assert.ok(owner === null || !next.out[owner]); if (owner === null) assert.ok(!next.level[tile] && !next.loan[tile]); assert.ok(!(next.loan[tile] && next.level[tile])); });
      next.owner.forEach((owner, tile) => {
        if (!next.level[tile]) return;
        const group = districtTiles(next, tile);
        assert.ok(group.every((item) => next.owner[item] === owner && !next.loan[item] && Math.abs(next.level[item] - next.level[tile]) <= 1), `grupo disparejo en ${tile}`);
      });
      const cards = [...next.decks.event.draw, ...next.decks.event.gone, ...next.decks.opportunity.draw, ...next.decks.opportunity.gone, ...next.passes.flat()];
      assert.deepEqual([cards.length, new Set(cards).size], [24, 24]);
      state = next;
    }
    broke += state.out.filter((why) => why === 'broke').length;
    assert.ok(state.result!.winners.length >= 1);
    assert.equal(cityRanking(state).length, seats);
  }
  assert.ok(broke > 20);
  assert.deepEqual([...phases].sort(), ['auction', 'buy', 'debt', 'manage', 'roll', 'travel']);
});

test('clásicas: el nivel alto gana más, la partida completa termina sola y se puede volver a comprobar', () => {
  const wins = [0, 0];
  let last = 0;
  for (let game = 0; game < 160; game += 1) {
    let state = start(2, game * 13, game % 2 ? CITY_FULL : 24);
    const random = seeded(game);
    const moves: Array<[number, AnyMove]> = [];
    while (city.turn(state) >= 0) { const seat = city.turn(state); const move = city.bot(state, (seat === game % 4 >> 1 ? 3 : 1) as Skill, random); moves.push([seat, move]); state = play(state, seat, move); }
    for (const seat of state.result!.winners) wins[seat === game % 4 >> 1 ? 1 : 0] += 1;
    if (game % 2 && state.result!.reason === 'last') last += 1;
    if (game < 6) { assert.deepEqual(replay({ game: 'city', seats: 2, seed: game * 13, goal: state.goal, moves, seat: 0 }), state.result); assert.equal(replay({ game: 'city', seats: 2, seed: game * 13, goal: state.goal, moves, seat: 0, rules: 1 }), null); }
  }
  assert.ok(wins[1] > wins[0] * 1.8, wins.join('-'));
  assert.ok(last > 70, `${last} de 80 terminaron con una sola persona`);
});

test('sin límite: se puede deber hasta $500, la primera bancarrota termina la partida y no hay última ronda', () => {
  const open = cityStart(3, 5, CITY_OPEN);
  const seat = cityTurn(open);
  const [rival, third] = [0, 1, 2].filter((item) => item !== seat);
  // Todo el color con hotel: una renta grande y conocida.
  const tile = 27;
  const rent = rentOf({ ...open, owner: open.owner.map((_, at) => districtTiles(open, tile).includes(at) ? rival : null), level: open.level.map((_, at) => districtTiles(open, tile).includes(at) ? 5 : 0) }, tile);
  const owned = (cash: number, mine: number[] = []) => landOn(patch(open, { cash: open.cash.map((value, who) => who === seat ? cash : value), owner: open.owner.map((_, at) => districtTiles(open, tile).includes(at) ? rival : mine.includes(at) ? seat : null), level: open.level.map((_, at) => districtTiles(open, tile).includes(at) ? 5 : 0) }), tile);
  const paid = (state: CityState) => state.trail!.reduce((sum, event) => sum + (event.type === 'money' && event.why === 'rent' ? event.amount : 0), 0);

  // Justo hasta -500: paga completo, sigue jugando y quien cobra recibe todo.
  const edge = owned(rent - CITY_CREDIT);
  assert.deepEqual([edge.cash[seat], edge.out[seat], edge.result, paid(edge)], [-CITY_CREDIT, null, null, rent]);
  assert.ok(city.moves({ ...edge, at: edge.order.indexOf(seat), phase: 'manage' }).every(({ type }) => type !== 'build' && type !== 'repay'));

  // Un peso más, sin nada que vender: bancarrota y se acaba, aunque queden dos personas.
  const fallen = owned(rent - CITY_CREDIT - 1);
  assert.equal(fallen.out[seat], 'broke');
  assert.equal(fallen.phase, 'over');
  assert.deepEqual([fallen.result!.reason, fallen.result!.winners], ['bankrupt', [rival]]);
  assert.equal(fallen.out[third], null);

  // Con una ciudad que hipotecar todavía se salva: primero junta y luego se cobra sola.
  const saved = owned(rent - CITY_CREDIT - 1, [1]);
  assert.equal(saved.phase, 'debt');
  const after = play(saved, seat, cityIdle(saved));
  assert.deepEqual([after.debt, after.out[seat], after.result], [null, null, null]);
  assert.ok(after.cash[seat] < 0 && after.cash[seat] >= -CITY_CREDIT);

  // Sin última ronda, y en los demás modos no hay crédito.
  let long = patch(open, { round: 5_000 });
  while (city.turn(long) === seat || long.round === 5_000) long = play(long, city.turn(long), cityIdle(long));
  assert.ok(long.round > 5_000 && !long.result);
  for (let game = 0; game < 24; game += 1) {
    let state = cityStart(2 + game % 3, game * 7 + 1, CITY_OPEN);
    const random = seeded(game);
    let moves = 0;
    while (city.turn(state) >= 0) { assert.ok((moves += 1) < 12_000, 'no termina'); const turn = city.turn(state); state = play(state, turn, city.bot(state, (1 + game % 3) as Skill, random)); }
    assert.equal(state.out.filter((why) => why === 'broke').length, 1);
  }
});
