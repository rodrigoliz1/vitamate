import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewSchema } from '../src/routes/coins.js';
import { matchSchema, moveSchema, roomChange, roomCode, roomSchema, soloSchema } from '../src/routes/games.js';
import { cleanVersion, dishRequestSchema } from '../src/services/dishAdvisor.js';

const id = '00000000-0000-4000-8000-000000000001';
const dish = { name: 'Pizza', count: 3, unit: 'rebanadas', gramsTotal: 360, calories: 900, proteinG: 38, carbohydratesG: 100, fatG: 38, ingredients: ['masa'], steps: [], prepMinutes: 0, difficulty: 'none' as const, note: '' };

test('con VITACOINS se apuesta entre personas y con entradas conocidas', () => {
  const match = { id, game: 'poker', people: [], bots: 3, level: 2, goal: 10, stake: 100 };
  assert.equal(matchSchema.safeParse(match).success, true);
  assert.equal(matchSchema.safeParse({ ...match, stake: 77 }).success, false);
  // Entre amistades se puede apostar en cualquier juego, pero nunca con bots en la mesa.
  assert.equal(matchSchema.safeParse({ ...match, game: 'chess', people: [id], bots: 0, goal: 0 }).success, true);
  assert.equal(matchSchema.safeParse({ ...match, game: 'cards', people: [id], bots: 1, goal: 0 }).success, false);
  assert.equal(matchSchema.safeParse({ ...match, game: 'cards', people: [id], bots: 1, goal: 0, stake: 0 }).success, true);
  assert.equal(matchSchema.safeParse({ ...match, game: 'chess', people: [], bots: 1, goal: 0 }).success, false);
  assert.equal(matchSchema.safeParse({ ...match, bots: 6 }).success, true);
  assert.equal(matchSchema.safeParse({ ...match, bots: 7 }).success, false);
  assert.equal(soloSchema.safeParse({ game: 'blackjack', level: 2, seats: 1, goal: 10 }).success, true);
});
test('el repaso de ajedrez no acepta números imposibles', () => {
  const review = { accuracy: 88, brilliant: 0, good: 20, inaccuracy: 2, mistake: 1, blunder: 0, missedMates: 0, hanging: 1, worst: 'e7e8q' };
  assert.equal(reviewSchema.safeParse(review).success, true);
  assert.equal(reviewSchema.safeParse({ ...review, accuracy: 120 }).success, false);
  assert.equal(reviewSchema.safeParse({ ...review, worst: 'z9' }).success, false);
});
test('un platillo con cuentas que no cuadran se corrige o se rechaza', () => {
  assert.equal(cleanVersion(dish)?.calories, 900);
  assert.ok(Math.abs(cleanVersion({ ...dish, calories: 300 })!.calories - 894) <= 5);
  assert.equal(cleanVersion({ ...dish, gramsTotal: 120 }), null);
  assert.equal(dishRequestSchema.safeParse({ name: 'Pizza', mealType: 'dinner', aim: { calories: 600, proteinG: 40, carbohydratesG: 60, fatG: 20 } }).success, true);
  assert.equal(dishRequestSchema.safeParse({ name: '', mealType: 'dinner', aim: { calories: 600, proteinG: 40, carbohydratesG: 60, fatG: 20 } }).success, false);
});
test('una sala de VITACITY lleva de dos a cuatro lugares y cambia una cosa a la vez', () => {
  const room = { id, goal: 12, people: [], bots: [1, 3], look: 'bolt' };
  assert.equal(roomSchema.safeParse(room).success, true);
  assert.equal(roomSchema.safeParse({ ...room, goal: 13 }).success, false);
  assert.equal(roomSchema.safeParse({ ...room, look: 'corona' }).success, false);
  assert.equal(roomSchema.safeParse({ ...room, bots: [1, 2, 3], people: [id] }).success, false);
  // La misma cuenta repetida cuenta una sola vez.
  assert.deepEqual(roomSchema.parse({ ...room, people: [id, id] }).people, [id]);
  assert.equal(roomChange.safeParse({ ready: true }).success, true);
  assert.equal(roomChange.safeParse({ ready: true, goal: 24 }).success, false);
  assert.equal(roomChange.safeParse({}).success, false);
  assert.equal(roomChange.safeParse({ cash: 9_999 }).success, false);
  assert.equal(roomCode.parse(' 5r49zt '), '5R49ZT');
  assert.equal(roomCode.safeParse('5R49Z').success, false);
  assert.equal(matchSchema.safeParse({ id, game: 'city', people: [id], bots: 0, goal: 12 }).success, false);
});
test('las jugadas de VITACITY y los préstamos sólo aceptan números posibles', () => {
  const ok = (move: unknown) => moveSchema.safeParse(move).success;
  for (const move of [{ type: 'roll' }, { type: 'buy' }, { type: 'bid', amount: 70 }, { type: 'go', steps: 3 }, { type: 'build', tile: 5 }, { type: 'offer', to: 1, give: { tiles: [1], cash: 0 }, take: { tiles: [], cash: 80 } }, { type: 'lend', to: 1, amount: 100, gift: false }, { type: 'ask', to: 1, want: 'double' }]) assert.equal(ok(move), true, JSON.stringify(move));
  for (const move of [{ type: 'bid', amount: -5 }, { type: 'bid', amount: 1.5 }, { type: 'go', steps: 9 }, { type: 'offer', to: 1, give: { tiles: [1], cash: -10 }, take: { tiles: [], cash: 0 } }, { type: 'lend', to: 1, amount: -100, gift: true }, { type: 'ask', to: 1, want: 'todo' }]) assert.equal(ok(move), false, JSON.stringify(move));
});
