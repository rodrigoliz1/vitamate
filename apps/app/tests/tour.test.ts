import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { placeOf, readingTime, TOUR, tourSteps, TOUR_VERSION } from '../src/tour/steps.ts';

const src = fileURLToPath(new URL('../src', import.meta.url));
const app = readFileSync(`${src}/App.tsx`, 'utf8');
const routes = [...app.matchAll(/path="(\/[^"]*)"/g)].map(([, path]) => path);
/** Pantallas a las que sólo se llega desde otra ya explicada. */
const INNER = new Set(['/', '/social/moderacion', '/social/etiqueta', '/social/persona', '/social/publicacion', '/social/u']);

/** Una función nueva sin paso dejaría el recorrido incompleto sin que nadie se entere. */
test('cada sección de la app tiene su paso en el recorrido', () => {
  const told = new Set(TOUR.flatMap(({ path, covers = [] }) => [path, ...covers]));
  const sections = new Set(routes.map((path) => { const [, first, second] = path.split('/'); return first === 'social' && second ? `/social/${second}` : `/${first}`; }));
  assert.deepEqual([...sections].filter((path) => !told.has(path) && !INNER.has(path)), []);
});

test('cada paso abre una pantalla que existe y señala algo que se dibuja', () => {
  const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(`${folder}/${entry.name}`) : entry.name.endsWith('.tsx') ? [`${folder}/${entry.name}`] : []);
  const code = files(src).map((file) => readFileSync(file, 'utf8')).join('\n');
  for (const step of TOUR) for (const { path, target } of [placeOf(step, true), placeOf(step, false)]) {
    assert.ok(routes.includes(path), `${step.id}: ${path}`);
    for (const [, name] of (target ?? '').matchAll(/\.([a-z-]+)/g)) assert.ok(new RegExp(`['"\`\\s]${name}['"\`\\s$]`).test(code), `${step.id}: .${name}`);
  }
  assert.equal(new Set(TOUR.map(({ id }) => id)).size, TOUR.length);
});

test('sin Premium no se abre una pantalla bloqueada', () => {
  const locked = app.split('<Route').filter((route) => route.includes('gated(')).map((route) => route.match(/path="([^"]+)"/)?.[1]);
  assert.ok(locked.includes('/coach') && locked.includes('/progreso'));
  for (const step of TOUR) assert.ok(!locked.includes(placeOf(step, false).path), step.id);
});

test('una cuenta nueva lo ve completo y quien ya lo vio sólo lo que se agregó', () => {
  const later = [...TOUR, { ...TOUR[1], id: 'nuevo', since: TOUR_VERSION + 1 }];
  assert.equal(tourSteps(0).length, TOUR.length);
  assert.equal(tourSteps(TOUR_VERSION).length, 0);
  assert.equal(tourSteps(undefined).length, TOUR_VERSION > 1 ? TOUR.filter(({ since }) => since > 1).length : 0);
  assert.deepEqual(tourSteps(TOUR_VERSION, later).map(({ id }) => id), ['nuevo']);
  for (const { text, id } of TOUR) assert.ok(readingTime(text) >= 4_000 && text.length <= 150, `${id}: ${text.length}`);
});
