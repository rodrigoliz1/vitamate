import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { appModules } from './helpers/modules.ts';

const app = await appModules();
test.after(() => app.close());
const { LESSONS, ROUTES, SUBJECTS, VIDEOS, lessonOfDay, nextLesson } = await app.load<typeof import('../src/learn/catalog.ts')>('/src/learn/catalog.ts');
const { parseLesson } = await app.load<typeof import('../src/learn/parse.ts')>('/src/learn/parse.ts');
const folder = fileURLToPath(new URL('../src/learn/content/', import.meta.url));

test('cada lección tiene texto en los dos idiomas, una respuesta correcta y dos que no', () => {
  assert.deepEqual(readdirSync(folder).map((name) => name.replace('.md', '')).sort(), LESSONS.map(({ id }) => id).sort());
  for (const { id, minutes } of LESSONS) {
    const parts = readFileSync(`${folder}${id}.md`, 'utf8').split('\n%%\n');
    assert.equal(parts.length, 2, id);
    const [es, en] = parts.map(parseLesson);
    for (const text of [es, en]) {
      assert.ok(text.question && text.practice, id);
      assert.deepEqual(text.answers.map(({ right }) => right).sort(), [false, false, true], id);
      const raw = JSON.stringify(text.blocks);
      assert.ok(!/%%|\*\*|undefined/.test(raw), id);
    }
    assert.deepEqual(es.blocks.map(({ kind }) => kind), en.blocks.map(({ kind }) => kind), id);
    const words = readFileSync(`${folder}${id}.md`, 'utf8').split('\n%%\n')[0].split(/\s+/).length;
    assert.ok(Math.abs(words / 180 - minutes) <= 0.6, `${id}: ${words} palabras no son ${minutes} min`);
  }
});
test('rutas, temas, fuentes y videos apuntan a algo que existe', () => {
  const ids = new Set(LESSONS.map(({ id }) => id));
  for (const route of ROUTES) for (const id of route.lessons) assert.ok(ids.has(id), id);
  for (const lesson of LESSONS) { assert.ok(SUBJECTS[lesson.subject], lesson.id); assert.ok(lesson.sources.length, lesson.id); for (const { url } of lesson.sources) if (url) assert.match(url, /^https:\/\//); }
  for (const video of VIDEOS) { assert.match(video.id, /^[\w-]{11}$/); assert.ok(SUBJECTS[video.subject]); }
});
test('la lectura del día no cambia al abrirla y no repite las leídas', () => {
  assert.equal(lessonOfDay('2026-12-30', []).id, lessonOfDay('2026-12-30', []).id);
  const picked = new Set(Array.from({ length: 23 }, (_, index) => lessonOfDay(`2027-01-${String(index + 1).padStart(2, '0')}`, []).id));
  assert.ok(picked.size > 12);
  assert.notEqual(nextLesson(LESSONS[0].id, [])?.id, LESSONS[0].id);
});
