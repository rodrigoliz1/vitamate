import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { moveSchema, soloSchema } from '../src/routes/games.js';

test('buscar pide sesión', async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of [['GET', '/v1/social/discover?q=cardio'], ['GET', '/v1/social/find?tag=cardio'], ['GET', '/v1/social/tags'], ['GET', '/v1/social/tags/cardio'], ['POST', '/v1/social/explore'], ['GET', '/v1/shop/suggest?q=ligas']] as const) assert.equal((await app.inject({ method, url, ...(method === 'POST' ? { payload: {} } : {}) })).statusCode, 401, url);
  await app.close();
});
test('Cuatro en línea: siete columnas y nada más', () => {
  assert.ok(moveSchema.safeParse({ col: 6 }).success);
  for (const move of [{ col: 7 }, { col: -1 }, { col: 1.5 }, { col: 1, extra: true }]) assert.equal(moveSchema.safeParse(move).success, false);
  assert.ok(soloSchema.safeParse({ game: 'line', level: 2, seats: 2 }).success);
  assert.equal(soloSchema.safeParse({ game: 'line', level: 2, seats: 3 }).success, false);
});
