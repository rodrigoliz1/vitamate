import assert from 'node:assert/strict';
import test from 'node:test';
import { matchSchema, moveSchema, soloSchema } from '../src/routes/games.js';
import { liveMediaSchema, liveSignalsSchema, liveStartSchema } from '../src/routes/live.js';
import { sellerSchema } from '../src/routes/shop.js';

const id = '7f3c1b0e-3a53-4b6e-9a51-0c4cf3a4f001';
const other = '7f3c1b0e-3a53-4b6e-9a51-0c4cf3a4f002';
const address = { name: 'Ana López', phone: '662 123 4567', line: 'Calle 1 #20', city: 'Hermosillo', state: 'Sonora', zip: '83000' };

test('el alta de vendedor pide RFC válido, categorías y aceptar las reglas', () => {
  const seller = { kind: 'person', legalName: 'Ana López', rfc: 'loaa 900101 ab1', phone: '662 123 4567', email: 'ana@correo.com', address, categories: ['equipment'], terms: true };
  assert.equal(sellerSchema.parse(seller).rfc, 'LOAA900101AB1');
  for (const change of [{ terms: false }, { categories: [] }, { categories: ['equipment', 'equipment'] }, { rfc: 'LOAA901301AB1' }, { rfc: 'XAXX010101000' }, { kind: 'business' }, { email: 'ana' }]) assert.ok(!sellerSchema.safeParse({ ...seller, ...change }).success, JSON.stringify(change));
});
test('una transmisión acepta título, público y hasta 30 productos', () => {
  const live = { id, title: '', audience: 'everyone' };
  assert.ok(liveStartSchema.safeParse(live).success);
  assert.ok(!liveStartSchema.safeParse({ ...live, audience: 'nadie' }).success);
  assert.ok(!liveStartSchema.safeParse({ ...live, title: 'a'.repeat(81) }).success);
  assert.ok(!liveStartSchema.safeParse({ ...live, products: Array.from({ length: 31 }, (_, n) => `7f3c1b0e-3a53-4b6e-9a51-0c4cf3a4f0${String(n + 10)}`) }).success);
  assert.ok(!liveSignalsSchema.safeParse({ to: id, signals: [{ join: true }] }).success, 'el aviso de entrada sólo lo pone el servidor');
  assert.ok(liveMediaSchema.safeParse({ step: 'watch' }).success);
  assert.ok(!liveMediaSchema.safeParse({ step: 'watch', session: 'ajena' }).success);
});
test('las jugadas y partidas respetan lugares y tablero', () => {
  assert.ok(moveSchema.safeParse({ from: 12, to: 28 }).success);
  for (const move of [{ from: 64, to: 1 }, { type: 'card', id: 108 }, { type: 'tile', tile: [7, 0], side: 'left' }, { type: 'ganar' }]) assert.ok(!moveSchema.safeParse(move).success, JSON.stringify(move));
  assert.ok(matchSchema.safeParse({ id, game: 'chess', people: [other] }).success);
  assert.ok(!matchSchema.safeParse({ id, game: 'chess', people: [other], bots: 1 }).success);
  assert.ok(soloSchema.safeParse({ game: 'sudoku', level: 1 }).success);
  assert.ok(!soloSchema.safeParse({ game: 'sudoku', level: 1, seats: 2 }).success);
});
