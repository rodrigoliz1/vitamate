import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';

for (const [method, url] of [['POST', '/v1/billing/promo-trial/claim'], ['DELETE', '/v1/auth/account']] as const) {
  test(`${method} ${url} sin contenido llega a la ruta aunque anuncie JSON`, async () => {
    const app = await buildApp({ logger: false });
    const response = await app.inject({ method, url, headers: { 'content-type': 'application/json' } });
    // Sin sesión responde 401: la petición ya pasó la lectura del cuerpo.
    assert.equal(response.statusCode, 401);
    await app.close();
  });
}

test('un JSON mal formado se sigue rechazando', async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: 'POST', url: '/v1/auth/request-password-reset', headers: { 'content-type': 'application/json' }, payload: '{' });
  assert.equal(response.statusCode, 400);
  await app.close();
});
