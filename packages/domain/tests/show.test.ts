import assert from 'node:assert/strict';
import test from 'node:test';
import { blackjack, blackjackShow, cards, cardsShow, poker, pokerShow, seeded, type BlackjackState, type CardsState, type Engine, type PokerState, type Show, type Skill } from '../src/index.ts';

interface Told { trail?: Array<{ n: number }>; told?: number }
/** Juega partidas completas y las cuenta paso por paso, como lo hace la pantalla. */
function follow<G extends Told & { over?: unknown }, M, S extends { flights: unknown[]; sweep: boolean }>(engine: Engine<G, M>, show: Show<S, G, never>, start: G, seat: number, random: () => number, clean: (scene: S) => unknown, check: (state: G, holds: number) => void) {
  let state = start;
  let scene = show.empty(engine.view(state, seat));
  let told = 0;
  for (let step = 0; step < 3000; step += 1) {
    const seen = engine.view(state, seat);
    const fresh = (seen.trail ?? []).filter(({ n }) => n > told);
    assert.equal(fresh.length, (state.told ?? 0) - told, 'no se pierde ningún evento entre jugadas');
    let holds = 0;
    for (const event of fresh) for (const next of show.steps(scene, event as never, seat)) { ({ scene } = next); holds += next.hold; assert.ok(next.hold >= 0 && next.hold < 5_000); }
    told = state.told ?? 0;
    assert.deepEqual(clean(scene), clean(show.scene(seen)));
    check(state, holds);
    if (state.over) return;
    state = engine.play(state, engine.turn(state), engine.bot(state, 1 as Skill, random))!;
  }
  assert.fail('no termina');
}
test('póker: contar los eventos deja la mesa igual que el estado', () => {
  const random = seeded(5);
  for (let turn = 0; turn < 40; turn += 1) follow<PokerState, never, never>(poker as never, pokerShow as never, poker.start(2 + turn % 6, turn * 71 + 3, [5, 10, 0][turn % 3]) as never, 0, random, (({ round, stacks, bets, pot, dealt, board, folded, holes, won, button }: ReturnType<typeof pokerShow.scene>) => ({ round, stacks, bets, pot, dealt, board, folded, won, button, holes: holes.map((hole, seat) => seat === 0 || folded[seat] || hole[0] === -1 ? 0 : hole) })) as never, () => undefined);
});
test('blackjack: contar los eventos deja la mesa igual que el estado', () => {
  const random = seeded(6);
  for (let turn = 0; turn < 60; turn += 1) {
    let holds = 0;
    follow<BlackjackState, never, never>(blackjack as never, blackjackShow as never, blackjack.start(1 + turn % 5, turn * 13 + 1, 10) as never, 0, random, (({ round, stacks, dealer, left, bets, hands }: ReturnType<typeof blackjackShow.scene>) => ({ round, stacks, dealer, left, bets, hands: hands.map((list) => list.map(({ cards: own, bet }) => ({ own, bet }))) })) as never, (_, much) => { holds = Math.max(holds, much); });
    assert.ok(holds < 40_000);
  }
});
test('VitaCards: contar los eventos deja la mesa igual que el estado', () => {
  const random = seeded(7);
  for (let turn = 0; turn < 40; turn += 1) follow<CardsState, never, never>(cards as never, cardsShow as never, cards.start(2 + turn % 4, turn * 17 + 5, turn % 2 ? 200 : 0) as never, 0, random, (({ round, hands, color, way, due, stock, scores, pile, closed }: ReturnType<typeof cardsShow.scene>) => ({ round, sizes: closed ? 0 : hands.map(({ length }) => length), mine: closed ? 0 : hands[0].map(({ id }) => id).sort(), color: closed ? 0 : color, way: closed ? 0 : way, due, stock, scores, top: closed ? 0 : pile[pile.length - 1]?.card.id })) as never, () => undefined);
});
test('los eventos no delatan cartas ajenas', () => {
  const table = poker.view(poker.start(5, 21), 2);
  const deal = table.trail!.find(({ type }) => type === 'deal') as { holes: number[][] };
  assert.ok(deal.holes.every((hole, seat) => seat === 2 ? hole[0] >= 0 : hole.every((card) => card === -1)));
  const vita = cards.view(cards.play(cards.start(3, 9), 0, { type: 'draw' }) ?? cards.start(3, 9), 1);
  for (const event of vita.trail!) { if (event.type === 'deal') assert.ok(event.hands.every((hand, seat) => seat === 1 || hand.every(({ id }) => id === -1))); if (event.type === 'take') assert.ok(event.cards.every(({ id }) => id === -1)); }
  let twentyOne = blackjack.start(1, 4);
  twentyOne = blackjack.play(twentyOne, 0, { type: 'bet', amount: 20 })!;
  if (twentyOne.phase !== 'bet') assert.ok(!JSON.stringify(blackjack.view(twentyOne, 0)).includes('"type":"turn"'));
});
