import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { lingoEventSchema, lingoProfileSchema } from '../src/routes/lingo.js';
import { samePhrase } from '../src/services/aiCache.js';

test('todo VitaLingo exige sesión', async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of [['GET', '/v1/lingo'], ['POST', '/v1/lingo/events'], ['PUT', '/v1/lingo/profile'], ['GET', '/v1/lingo/board?day=2026-12-31'], ['DELETE', '/v1/lingo'], ['GET', '/v1/lingo/editions'], ['POST', '/v1/lingo/reports'], ['POST', '/v1/lingo/exams'], ['POST', '/v1/lingo/exams/00000000-0000-4000-8000-000000000001']] as const) {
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

test('cada edición acepta sólo lo suyo', () => {
  const now = new Date().toISOString(), good = { id: '00000000-0000-4000-8000-000000000001', at: now, day: now.slice(0, 10), course: 'es-en', edition: 2, kind: 'lesson', unit: 'en2.u007', node: 8, done: true, correct: 17, mistakes: 3, strong: [], weak: [], marks: ['en2.w00187:p3h'], seconds: 90 };
  const ok = (event: unknown) => lingoEventSchema.safeParse(event).success;
  assert.ok(ok(good)); assert.ok(ok({ ...good, kind: 'practice', unit: undefined, node: undefined })); assert.ok(ok({ ...good, kind: 'jump', through: true }));
  for (const change of [{ edition: undefined }, { edition: 3 }, { unit: 'saludos' }, { unit: 'fr2.u007' }, { unit: 'en2.u999' }, { node: 9 }, { strong: ['saludos:w0'] }, { marks: ['fr2.w00187:p3'] }, { marks: ['en2.w00187:p9'] }, { kind: 'legend' }, { kind: 'exam', exam: 'en2.e001' }, { exam: 'en2.e001' }, { at: now.replace(/\.\d+Z/, 'Z') }]) assert.ok(!ok({ ...good, ...change }), JSON.stringify(change));
  assert.ok(!ok({ ...good, edition: undefined, unit: 'saludos', marks: undefined, node: 7 }), 'la edición 1 tiene cinco lecciones');
});

test('la misma comida escrita de otra forma no se vuelve a preguntar', () => {
  assert.equal(samePhrase(' 2 Tacos  al pastor. '), samePhrase('2 tacos al pastor'));
  assert.notEqual(samePhrase('1.5 litros de leche'), samePhrase('15 litros de leche'));
});
