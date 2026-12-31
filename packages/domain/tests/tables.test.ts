import assert from 'node:assert/strict';
import test from 'node:test';
import { adviseBlackjack, bestFive, betRange, blackjack, blackjackMoves, blackjackTotal, idleMove, engineOf, leftEnd, poker, pokerOptions, pokerRank, pokerScore, replay, seeded, type AnyMove, type AnyState, type BlackjackMove, type BlackjackState, type PokerState } from '../src/index.ts';

/** «Kh» a número. */
const c = (text: string): number => 'shcd'.indexOf(text.slice(-1)) * 13 + ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'].indexOf(text.slice(0, -1));
const cs = (text: string) => text.split(' ').map(c);
const table = (shoe: string, seats = 1, chips = 1000): BlackjackState => ({ ...blackjack.start(seats, 7, 0, chips), shoe: [...cs(shoe), ...Array.from({ length: 100 }, () => c('5s'))], stock: 100 });
const go = (state: BlackjackState, ...moves: BlackjackMove[]) => moves.reduce((now, move) => { const next = blackjack.play(now, blackjack.turn(now), move); assert.ok(next, `no se pudo ${move.type}`); return next; }, state);
const bet = (amount: number): BlackjackMove => ({ type: 'bet', amount });

test('blackjack paga 3 a 2 y empata contra otro blackjack', () => {
  // Orden: persona, casa, persona, casa.
  const paid = go(table('As 9h Kh 8h'), bet(100));
  assert.equal(paid.stacks[0], 1150); assert.equal(paid.closed!.hands[0][0].result, 'blackjack'); assert.equal(paid.phase, 'bet');
  const push = go(table('As Kd Kh Ah'), bet(100));
  assert.equal(push.stacks[0], 1000); assert.equal(push.closed!.hands[0][0].result, 'push');
});
test('la casa se planta en 17 suave y roba con 16', () => {
  const soft = go(table('Ts 6h 8h Ah'), bet(100), { type: 'stand' });
  assert.deepEqual(soft.closed!.dealer, cs('6h Ah')); assert.equal(soft.stacks[0], 1100);
  const draws = go(table('Ts 6h 8h Th 5c'), bet(100), { type: 'stand' });
  assert.equal(blackjackTotal(draws.closed!.dealer).total, 21); assert.equal(draws.stacks[0], 900);
});
test('el seguro paga 2 a 1 sólo si la casa tiene blackjack', () => {
  const saved = go(table('Ts Ah 8h Kh'), bet(100), { type: 'insure' });
  assert.equal(saved.stacks[0], 1000); assert.equal(saved.closed!.net[0], 0);
  const lost = go(table('Ts Ah 8h 8d'), bet(100), { type: 'insure' }, { type: 'stand' });
  assert.equal(lost.closed!.net[0], -150);
});
test('se separa hasta cuatro manos, se dobla después y los ases reciben una carta', () => {
  let state = go(table('8s 6h 8h Td 8c 3s 8d 2s 9s 4s'), bet(100), { type: 'split' });
  assert.equal(state.hands[0].length, 2);
  state = go(state, { type: 'split' });
  assert.equal(state.hands[0].length, 3); assert.equal(state.total[0], 300);
  while (state.phase === 'play') { const next = blackjack.play(state, 0, { type: blackjackMoves(state).includes('split') ? 'split' : 'stand' }); state = next!; assert.ok(state.hands[0].length <= 4); }
  const aces = go(table('As 6h Ah Td Ks 5h 5d'), bet(100), { type: 'split' });
  assert.equal(aces.phase, 'bet'); assert.equal(aces.closed!.hands[0][0].cards.length, 2); assert.equal(aces.closed!.hands[0][0].result === 'blackjack', false, '21 después de separar no es blackjack');
});
test('apostar tiene límites y fuera de turno también vale', () => {
  const state = blackjack.start(3, 9);
  assert.equal(blackjack.play(state, 0, bet(3)), null); assert.equal(blackjack.play(state, 0, bet(1002)), null); assert.equal(blackjack.play(state, 0, bet(18)), null);
  const last = blackjack.play(state, 2, bet(20))!;
  assert.equal(last.turn, 0); assert.equal(blackjack.play(last, 2, bet(20)), null);
  const out = blackjack.play(blackjack.play(last, 0, bet(0))!, 1, bet(20))!;
  assert.equal(out.hands[0].length, 0); assert.equal(out.hands[2].length, 1);
});
test('la carta tapada y el mazo no salen del servidor', () => {
  const state = go(table('Ts 6h 8h Th'), bet(100));
  const seen = blackjack.view(state, 0);
  assert.equal(seen.dealer[1], -1); assert.equal(seen.shoe.length, 0); assert.equal(seen.seed, 0);
});
test('la estrategia básica aconseja lo conocido', () => {
  const advice = (shoe: string) => adviseBlackjack(go(table(shoe), bet(100)));
  assert.equal(advice('8s Th 8h 5h'), 'split'); assert.equal(advice('6s 6h 5h 5d'), 'double'); assert.equal(advice('Ts Th 6h 5d'), 'hit'); assert.equal(advice('Ts 6h 6h 5d'), 'stand'); assert.equal(advice('Ts 6h Kh 5d'), 'stand'); assert.equal(advice('As 9h 7h 5d'), 'hit');
});
test('mesas de blackjack al azar: las fichas siempre cuadran y todo termina', () => {
  const random = seeded(3);
  for (let turn = 0; turn < 250; turn += 1) {
    const seats = 1 + turn % 5;
    let state = blackjack.start(seats, turn * 31, 10, [50, 100, 1000][turn % 3]);
    const moves: Array<[number, AnyMove]> = [];
    for (let step = 0; state.over === undefined; step += 1) {
      assert.ok(step < 900, 'no termina');
      const seat = state.turn;
      const { min, max } = betRange(state, seat);
      const options: BlackjackMove[] = state.phase === 'bet' ? [bet(min), bet(max), bet(Math.floor(max / 4) * 2 >= min ? Math.floor(max / 4) * 2 : min)] : blackjack.moves(state);
      const move = random() < .01 ? { type: 'leave' as const } : options[Math.floor(random() * options.length)];
      const before = state.stacks[seat];
      const next = blackjack.play(state, seat, move);
      assert.ok(next, JSON.stringify(move));
      assert.ok(next.stacks.every((chips) => chips >= 0 && Number.isInteger(chips))); assert.ok(before >= 0);
      moves.push([seat, move]); state = next;
    }
    if (state.buyin === 1000) assert.deepEqual(replay({ game: 'blackjack', seats, seed: turn * 31, goal: 10, moves, seat: 0 })?.scores, state.stacks);
  }
});

test('póker ordena bien las manos', () => {
  const hands = ['As Kd 9h 7c 3d 2s 4h', '2s 2d 9h 7c Kd Js 4h', '2s 2d 9h 9c Kd Js 4h', '9s 9d 9h 7c Kd Js 4h', 'As 2d 3h 4c 5d Ks Kh', '2s 3d 4h 5c 6d Ks Kh', '2s 9s 4s Js Ks 3d 3h', '9s 9d 9h 7c 7d Js 4h', '9s 9d 9h 9c 7d 7s 7h', 'As 2s 3s 4s 5s Kd Kh', '5s 6s 7s 8s 9s Ad Ah', 'Ts Js Qs Ks As 2d 2h'];
  const scores = hands.map((hand) => pokerScore(cs(hand)));
  scores.slice(1).forEach((score, index) => assert.ok(score > scores[index], hands[index + 1]));
  assert.deepEqual(scores.map(pokerRank), ['high', 'pair', 'two', 'three', 'straight', 'straight', 'flush', 'full', 'four', 'straightFlush', 'straightFlush', 'royal']);
  assert.equal(pokerScore(cs('As Kd 9h 7c 5d 2s 3h')), pokerScore(cs('Ah Kc 9d 7s 5h 2d 3c')), 'mismas cinco cartas, empate');
  assert.equal(pokerRank(pokerScore(cs('9s 9d 9h 7c 7d 7s 4h'))), 'full');
  assert.deepEqual(bestFive(cs('9s 9d 9h 7c 7d Js 4h')).sort(), cs('9s 9d 9h 7c 7d').sort());
});
const holdem = (stacks: number[], holes: string[], board: string, button = 0): PokerState => {
  const base = poker.start(stacks.length, button + stacks.length * 100);
  // Se rehacen las ciegas sobre las fichas pedidas.
  const total = base.total; const list = stacks.map((chips, seat) => chips - total[seat]);
  const [a, b, d, e, f] = cs(board);
  return { ...base, stacks: list, holes: holes.map(cs), deck: [0, a, b, d, 0, e, 0, f, ...Array(20).fill(0)] };
};
test('tres botes distintos cuando todos se quedan sin fichas', () => {
  let state = holdem([100, 300, 500], ['As Ah', 'Ks Kh', 'Qs Qh'], '2c 7d 9h 3s 4c');
  const total = 900;
  while (!state.closed) { const { max, canRaise } = pokerOptions(state); state = poker.play(state, state.turn, canRaise ? { type: 'raise', amount: max } : { type: 'call' })!; }
  const { pots, net } = state.closed!;
  assert.deepEqual(pots, [{ amount: 300, winners: [0] }, { amount: 400, winners: [1] }, { amount: 200, winners: [2] }]);
  assert.deepEqual(net, [200, 100, -300]); assert.equal(state.stacks.reduce((a, b) => a + b, 0) + state.total.reduce((a, b) => a + b, 0), total);
});
test('una subida incompleta no reabre las apuestas', () => {
  // El lugar 2 (ciega grande) sólo alcanza a subir un poco.
  let state = holdem([1000, 1000, 70], ['As Ah', 'Ks Kh', 'Qs Qh'], '2c 7d 9h 3s 4c');
  assert.equal(state.turn, state.button);
  const [first, second, short] = [state.turn, state.small, state.big];
  state = { ...state, stacks: state.stacks.map((_, seat) => seat === short ? 50 : 1000 - state.total[seat]) };
  state = poker.play(state, first, { type: 'raise', amount: 60 })!;
  state = poker.play(state, second, { type: 'call' })!;
  state = poker.play(state, short, { type: 'raise', amount: 70 })!;
  assert.equal(state.turn, first); assert.equal(pokerOptions(state).canRaise, false); assert.equal(pokerOptions(state).call, 10);
  assert.equal(poker.play(state, first, { type: 'raise', amount: 200 }), null);
});
test('entre dos, el botón pone la ciega chica y abre; después habla el otro', () => {
  let state = poker.start(2, 40);
  assert.equal(state.small, state.button); assert.equal(state.turn, state.button);
  state = poker.play(state, state.turn, { type: 'call' })!;
  assert.equal(state.turn, state.big, 'la ciega grande todavía puede subir'); assert.equal(pokerOptions(state).canRaise, true);
  state = poker.play(state, state.turn, { type: 'check' })!;
  assert.equal(state.board.length, 3); assert.equal(state.turn, state.big);
});
test('las cartas ajenas no salen del servidor, ni al terminar sin enseñar', () => {
  let state = poker.start(3, 77);
  const seen = poker.view(state, 1);
  assert.deepEqual(seen.holes[0], [-1, -1]); assert.equal(seen.holes[1].length, 2); assert.ok(seen.holes[1][0] >= 0); assert.equal(seen.deck.length, 0); assert.equal(seen.seed, 0);
  state = poker.play(state, state.turn, { type: 'fold' })!; state = poker.play(state, state.turn, { type: 'fold' })!;
  assert.equal(state.closed!.shown, false); assert.ok(state.closed!.holes.flat().every((card) => card === -1));
});
test('mesas de póker con bots: las fichas cuadran, todo termina y se puede repetir', () => {
  const random = seeded(11);
  for (let turn = 0; turn < 60; turn += 1) {
    const seats = 2 + turn % 4;
    const goal = [0, 5, 10][turn % 3];
    let state = poker.start(seats, turn * 97 + 1, goal);
    const moves: Array<[number, AnyMove]> = [];
    for (let step = 0; !state.over; step += 1) {
      assert.ok(step < 4000, 'no termina');
      const seat = state.turn;
      const all = poker.moves(state);
      const move = turn % 2 ? all[Math.floor(random() * all.length)] : poker.bot(state, 1, random);
      const next = poker.play(state, seat, move);
      assert.ok(next, `${JSON.stringify(move)} ${JSON.stringify(pokerOptions(state))}`);
      assert.equal(next.stacks.reduce((a, b) => a + b, 0) + next.total.reduce((a, b) => a + b, 0), seats * 1000);
      moves.push([seat, move]); state = next;
    }
    assert.deepEqual(replay({ game: 'poker', seats, seed: turn * 97 + 1, goal, moves })?.scores, state.over.scores);
  }
});
test('levantarse de la mesa conserva lo ganado y la mesa sigue', () => {
  let state = poker.start(3, 5);
  const [who] = [state.big];
  state = poker.play(state, who, { type: 'leave' })!;
  assert.equal(state.left[who], true); assert.notEqual(state.turn, who); assert.equal(leftEnd('poker', state, who)!.results![who], 'loss');
  for (let step = 0; step < 20 && !state.over; step += 1) { state = poker.play(state, state.turn, idleMove('poker', state) as never)!; assert.notEqual(state.turn, who); }
  let duo = blackjack.start(2, 8);
  duo = blackjack.play(duo, 0, { type: 'leave' })!;
  assert.equal(duo.turn, 1); assert.equal(duo.stacks[0], 1000);
  duo = blackjack.play(duo, 1, bet(20))!; assert.equal(duo.hands[0].length, 0);
  assert.ok(engineOf('blackjack').play(duo as AnyState, 1, { type: 'leave' })!);
});
