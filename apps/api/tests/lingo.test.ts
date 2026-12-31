import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { lingoAiSchema, lingoEventSchema, lingoProfileSchema } from '../src/routes/lingo.js';

test('todo VitaLingo exige sesión', async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of [['GET', '/v1/lingo'], ['POST', '/v1/lingo/events'], ['PUT', '/v1/lingo/profile'], ['GET', '/v1/lingo/board?day=2026-12-31'], ['POST', '/v1/lingo/speak'], ['POST', '/v1/lingo/ai'], ['DELETE', '/v1/lingo']] as const) {
    const response = await app.inject({ method, url, ...(method === 'POST' || method === 'PUT' ? { payload: {} } : {}) });
    assert.equal(response.statusCode, 401, `${method} ${url}`);
  }
  await app.close();
});

test('un suceso no puede traer XP, lecciones que no existen ni fechas inventadas', () => {
  const now = new Date().toISOString();
  const event = { id: '00000000-0000-4000-8000-000000000001', at: now, day: now.slice(0, 10), course: 'es-en', kind: 'lesson', unit: 'saludos', node: 0, done: true, correct: 11, mistakes: 0, strong: ['saludos:w0'], weak: [], seconds: 90 };
  assert.ok(lingoEventSchema.safeParse(event).success);
  for (const change of [{ xp: 999 }, { unit: 'inventada' }, { node: 9 }, { course: 'es-zz' }, { correct: 500 }, { day: '2020-01-01' }, { kind: 'buy' }, { strong: ['<x>'] }]) assert.equal(lingoEventSchema.safeParse({ ...event, ...change }).success, false, JSON.stringify(change));
  const profile = { course: 'es-fr', goal: 20, reason: 'viajar', reminder: '', ranked: false, sound: true, speak: false, onboarded: true, updatedAt: now };
  assert.ok(lingoProfileSchema.safeParse(profile).success);
  assert.equal(lingoProfileSchema.safeParse({ ...profile, goal: 1000 }).success, false);
});

test('Pico sólo acepta tareas, escenas y niveles conocidos, con textos cortos', () => {
  const chat = { task: 'chat', course: 'es-en', level: 'B1', scene: 'cafe', messages: [{ role: 'user', text: 'Hello' }] };
  assert.ok(lingoAiSchema.safeParse(chat).success);
  for (const change of [{ scene: 'otra' }, { level: 'Z9' }, { task: 'code' }, { messages: [{ role: 'system', text: 'x' }] }, { messages: [{ role: 'user', text: 'x'.repeat(900) }] }]) assert.equal(lingoAiSchema.safeParse({ ...chat, ...change }).success, false, JSON.stringify(change));
});
