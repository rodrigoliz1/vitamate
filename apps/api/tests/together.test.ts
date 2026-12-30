import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { privateEntrySchema, sharedWorkoutSchema } from '../src/routes/together.js';

const id = '00000000-0000-4000-8000-000000000001';
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

test('ejercicio con amigos, lo privado, fotos de progreso y resumen semanal exigen sesión', async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of [
    ['POST', '/v1/social/workouts'], ['POST', `/v1/social/workouts/${id}/answer`], ['GET', '/v1/social/private'], ['POST', '/v1/social/private/taken'], ['POST', `/v1/social/private/couples/${id}`], ['PUT', `/v1/social/private/couples/${id}`],
    ['DELETE', `/v1/social/private/couples/${id}`], ['POST', `/v1/social/private/people/${id}/entries`], ['POST', `/v1/social/private/entries/${id}/answer`], ['PUT', `/v1/social/private/people/${id}/mute`],
    ['GET', '/v1/progress-photos'], ['POST', '/v1/progress-photos'], ['DELETE', `/v1/progress-photos/${id}`], ['POST', '/v1/coach/weekly'],
  ] as const) {
    const response = await app.inject({ method, url, ...(method === 'POST' || method === 'PUT' ? { payload: { accept: true } } : {}) });
    assert.equal(response.statusCode, 401, `${method} ${url}`);
  }
  await app.close();
});
test('lo privado sólo acepta fecha, tiempo e intensidad', () => {
  const entry = { id, at: ago(1), minutes: 20, intensity: 2 };
  assert.ok(privateEntrySchema.safeParse(entry).success);
  // Anticoncepción, notas o cualquier otro detalle nunca salen de la cuenta de quien los escribió.
  for (const extra of [{ note: 'x' }, { protected: false }, { finish: 'inside' }, { next: 'pregnancy' }, { kcal: 80 }]) assert.equal(privateEntrySchema.safeParse({ ...entry, ...extra }).success, false);
  for (const change of [{ minutes: 0 }, { minutes: 601 }, { intensity: 4 }, { at: ago(90) }, { at: ago(-2) }]) assert.equal(privateEntrySchema.safeParse({ ...entry, ...change }).success, false);
});
test('el ejercicio compartido valida deporte, tiempo y personas', () => {
  const workout = { id, sport: 'tennis', minutes: 60, at: ago(1), together: false, score: '6-4', outcome: 'won', people: [id] };
  assert.ok(sharedWorkoutSchema.safeParse(workout).success);
  for (const change of [{ sport: 'sexo' }, { minutes: 0 }, { people: [] }, { people: Array(10).fill(id) }, { outcome: 'otro' }, { at: ago(90) }]) assert.equal(sharedWorkoutSchema.safeParse({ ...workout, ...change }).success, false, JSON.stringify(change));
});
