import assert from 'node:assert/strict';
import test from 'node:test';
import { BOARD_GAMES, IDLE_LIMIT, botAct, city, cityBeat, cityShow, engineOf, idleMove, idleTimes, isTimed, noteTurn, seeded, turnSeconds, type AnyState, type BoardGame, type CityState } from '../src/index.ts';

test('VITACITY: contar los eventos deja el tablero igual que el estado, en todas las jugadas', () => {
  const random = seeded(12);
  for (let game = 0; game < 40; game += 1) {
    let state = city.start(2 + game % 3, game * 97 + 5, game % 2 ? 24 : 12);
    let scene = cityShow.empty(state);
    let told = 0;
    for (let step = 0; step < 3_000; step += 1) {
      const seen = city.view(state, 0);
      const fresh = seen.trail!.filter(({ n }) => n > told);
      assert.equal(fresh.length, state.told! - told, 'no se pierde ningún evento');
      let hold = 0;
      for (const event of fresh) for (const next of cityShow.steps(scene, event, 0)) { ({ scene } = next); hold += next.hold; }
      told = state.told!;
      if (step) assert.equal(hold, cityBeat(state));
      assert.ok(hold < 40_000, `${hold}`);
      const clean = ({ round, seat, pos, cash, out, jail, owner, level, loan, pot }: typeof scene) => ({ round, seat, pos, cash, out, jail, owner, level, loan, pot });
      assert.deepEqual(clean(scene), state.result ? { ...clean(cityShow.scene(seen)), round: scene.round, seat: scene.seat } : clean(cityShow.scene(seen)));
      if (state.result) break;
      const seat = city.turn(state);
      state = city.play(state, seat, random() < .01 ? { type: 'quit' } : city.bot(state, (1 + game % 3) as 1 | 2 | 3, random))!;
      assert.ok(state);
    }
    assert.ok(state.result);
  }
});
test('el reloj cubre los juegos en vivo y deja en paz a los de turnos', () => {
  assert.deepEqual(BOARD_GAMES.filter(isTimed), ['domino', 'cards', 'blackjack', 'poker', 'city']);
  for (const game of BOARD_GAMES.filter(isTimed)) {
    const engine = engineOf(game);
    let state: AnyState = engine.start(3, 4, game === 'city' ? 12 : 200);
    const random = seeded(3);
    for (let step = 0; step < 400 && !engine.end(state); step += 1) {
      const seconds = turnSeconds(game, state);
      assert.ok(seconds >= 12 && seconds < 130, `${game} ${seconds}`);
      const seat = engine.turn(state);
      const [who, move] = botAct(game, state, 2, random);
      const next = engine.play(state, who, move)!;
      state = noteTurn(game, state, next, who, false) as AnyState;
      assert.equal(idleTimes(state, seat), 0);
    }
  }
});
test('tres turnos automáticos seguidos son el límite, y jugar una vez los borra', () => {
  for (const game of ['cards', 'domino', 'poker', 'blackjack', 'city'] as BoardGame[]) {
    const engine = engineOf(game);
    let state: AnyState = engine.start(3, 11, game === 'city' ? 24 : game === 'cards' || game === 'domino' ? 500 : 0);
    const random = seeded(5);
    let turns = 0;
    for (let step = 0; step < 600 && idleTimes(state, 0) < IDLE_LIMIT && !engine.end(state); step += 1) {
      const seat = engine.turn(state);
      const auto = seat === 0;
      const move = auto ? idleMove(game, state) ?? engine.bot(state, 2, random) : engine.bot(state, 2, random);
      const before = idleTimes(state, 0);
      state = noteTurn(game, state, engine.play(state, seat, move)!, seat, auto) as AnyState;
      if (idleTimes(state, 0) > before) turns += 1;
    }
    assert.equal(turns, IDLE_LIMIT, game);
    const back = noteTurn(game, state, state, 0, false);
    assert.equal(idleTimes(back, 0), 0);
  }
});
test('en VITACITY varias decisiones del mismo turno cuentan una sola falta', () => {
  let state = city.start(2, 1) as CityState;
  const seat = city.turn(state);
  let step = 0;
  while (state.round === 1 && state.order[state.at] === seat && step < 20) { const who = city.turn(state); state = noteTurn('city', state, city.play(state, who, idleMove('city', state) as never)!, who, who === seat); step += 1; }
  assert.equal(idleTimes(state, seat), 1);
});
