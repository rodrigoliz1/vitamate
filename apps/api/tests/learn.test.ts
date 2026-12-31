import assert from 'node:assert/strict';
import test from 'node:test';
import { COURSE_SOURCES, COURSES } from '@vitamate/domain/learn-content';
import { buildApp } from '../src/app.js';
import { eventSchema, profileSchema } from '../src/routes/learn.js';
import { mergeCourses } from '../src/services/learnContent.js';
import { checkGenerated, lessonBrief, reviewSource } from '../src/services/learnTutor.js';

test('todo VITALEARN exige sesión, y publicar exige la llave de administración', async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of [['GET', '/v1/learn'], ['POST', '/v1/learn/events'], ['PUT', '/v1/learn/profile'], ['GET', '/v1/learn/content'], ['GET', '/v1/learn/board?day=2026-12-31'], ['POST', '/v1/learn/certificates'], ['DELETE', '/v1/learn'], ['POST', '/v1/learn/tutor'], ['POST', '/v1/learn/practice'], ['PUT', '/v1/learn/admin/courses']] as const) {
    const response = await app.inject({ method, url, ...(method === 'POST' || method === 'PUT' ? { payload: { lesson: 'nu-energia', mode: 'ask' } } : {}) });
    assert.equal(response.statusCode, 401, `${method} ${url}`);
  }
  await app.close();
});
test('un suceso no puede traer XP ni fechas inventadas', () => {
  const now = new Date();
  const event = { id: '00000000-0000-4000-8000-000000000001', type: 'lesson', ref: 'nu-energia', at: now.toISOString(), day: now.toISOString().slice(0, 10), seconds: 90, answers: [{ x: 'nu-energia-e1', r: 1 }] };
  assert.ok(eventSchema.safeParse(event).success);
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  for (const change of [{ xp: 500 }, { day: ago(10).slice(0, 10) }, { at: ago(-1) }, { at: ago(90), day: ago(90).slice(0, 10) }, { type: 'exam' }, { answers: [] }]) assert.equal(eventSchema.safeParse({ ...event, ...change }).success, false, JSON.stringify(change));
  const profile = { interests: ['body'], knowledge: 1, goal: { kind: 'minutes', value: 5 }, format: 'mixed', reminder: '20:00', ranked: false, sound: true, calm: false, activeCourse: '', onboarded: true, updatedAt: now.toISOString() };
  assert.ok(profileSchema.safeParse(profile).success);
  assert.equal(profileSchema.safeParse({ ...profile, weightKg: 70 }).success, false);
});
test('publicar, corregir y despublicar sin tocar la app', () => {
  const source = COURSE_SOURCES[0].replace('version: 1', 'version: 2').replace('title: Fundamentos de nutrición', 'title: Nutrición corregida');
  assert.equal(mergeCourses([]).length, 3);
  assert.equal(mergeCourses([{ course: 'nutricion-fundamentos', version: 2, status: 'published', source }])[0].title, 'Nutrición corregida');
  assert.equal(mergeCourses([{ course: 'nutricion-fundamentos', version: 2, status: 'unpublished', source }]).length, 2);
  // Una publicación incompleta no sustituye a la buena.
  assert.equal(mergeCourses([{ course: 'nutricion-fundamentos', version: 2, status: 'published', source: 'id: nutricion-fundamentos' }])[0].units.length, 4);
  assert.match(reviewSource(source, 'published', '').errors.join(), /revisó/);
  assert.deepEqual(reviewSource(source, 'published', 'Nutrióloga').errors, []);
});
test('el tutor recibe la lección y nada más; la práctica generada se filtra', () => {
  const course = COURSES[0];
  const lesson = course.units[0].lessons[0];
  assert.match(lessonBrief(course, lesson), /4 kilocalorías/);
  const item = { concept: lesson.concepts[0].id, prompt: '¿Cuál de estos da energía?', options: ['Grasa', 'Agua', 'Sal'], correct: 0, explanation: 'La grasa aporta energía.', difficulty: 1 };
  assert.equal(checkGenerated(lesson, { items: [item] }).length, 1);
  for (const bad of [{ concept: 'otro' }, { options: ['A', 'a', 'B'] }, { correct: 5 }, { prompt: lesson.exercises[0].prompt }]) assert.equal(checkGenerated(lesson, { items: [{ ...item, ...bad }] }).length, 0, JSON.stringify(bad));
  assert.equal(checkGenerated(lesson, 'basura').length, 0);
});
