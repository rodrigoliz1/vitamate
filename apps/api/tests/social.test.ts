import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { socialError } from '../src/repositories/socialRepository.js';
import { challengeSchema, today } from '../src/routes/social.js';
import { noticeText } from '../src/services/socialNotices.js';

const day = new Date().toISOString().slice(0, 10);

test('todo lo social, salvo ver si un username está libre, exige sesión', async () => {
  const app = await buildApp({ logger: false });
  const id = '00000000-0000-0000-0000-000000000001';
  for (const [method, url] of [['GET', '/v1/social'], ['PUT', '/v1/social/username'], ['PUT', '/v1/social/activity'], ['PUT', '/v1/social/sharing'], ['POST', '/v1/social/friends'], ['POST', `/v1/social/friends/${id}/accept`], ['DELETE', `/v1/social/friends/${id}`], ['POST', `/v1/social/friends/${id}/cheers`], ['POST', `/v1/social/blocks/${id}`], ['DELETE', `/v1/social/blocks/${id}`], ['POST', '/v1/social/cheers/read'], ['POST', '/v1/social/challenges'], ['POST', `/v1/social/challenges/${id}/join`], ['DELETE', `/v1/social/challenges/${id}/membership`]] as const) {
    assert.equal((await app.inject({ method, url })).statusCode, 401, `${method} ${url}`);
  }
  const invalid = await app.inject({ method: 'GET', url: '/v1/social/username?value=a' });
  assert.deepEqual(invalid.json(), { available: false });
  await app.close();
});

test('un reto en equipo necesita meta y el día no se puede inventar', () => {
  const base = { mode: 'together', metric: 'sessions', target: null, days: 7, friendIds: ['7f3c1b0e-3a53-4b6e-9a51-0c4cf3a4f001'], today: day };
  assert.equal(challengeSchema.safeParse(base).success, false);
  assert.equal(challengeSchema.safeParse({ ...base, target: 6 }).success, true);
  assert.equal(challengeSchema.safeParse({ ...base, metric: 'plan' }).success, true);
  assert.equal(challengeSchema.safeParse({ ...base, metric: 'weight_loss', target: 5 }).success, false);
  assert.equal(today.safeParse('2020-01-01').success, false);
});

test('traduce los errores de la base y no filtra los desconocidos', () => {
  assert.equal((socialError({ message: 'USERNAME_TAKEN' }) as Error & { statusCode: number }).statusCode, 409);
  assert.equal((socialError({ code: 'PGRST202', message: 'x' }) as Error & { code: string }).code, 'SOCIAL_NOT_READY');
  assert.equal((socialError({ message: 'boom' }) as Error & { statusCode?: number }).statusCode, undefined);
  assert.equal(noticeText({ type: 'cheer', kind: 'great' }, 'Ana', false), 'Ana: ¡Vas muy bien!');
});
