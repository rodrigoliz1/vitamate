import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { appModules } from './helpers/modules.ts';

const app = await appModules();
test.after(() => app.close());
const { findPlaces, places } = await app.load<typeof import('../src/social/places.ts')>('/src/social/places.ts');
const all = places();
const top = (query: string) => findPlaces(all, query)[0]?.path;

test('el buscador encuentra juegos, audiolibros, cursos y secciones', () => {
  assert.equal(top('ajedrez'), '/juegos/chess');
  assert.equal(top('poker'), '/juegos/poker');
  assert.ok(findPlaces(all, 'audiolibro').length > 5);
  assert.ok(findPlaces(all, 'atomic').some(({ path }) => path === '/aprende/habitos'));
  assert.equal(top('pastillas'), '/pastillero');
  assert.equal(top('nutrición'), findPlaces(all, 'NUTRICION')[0].path);
  assert.ok(findPlaces(all, 'inglés').some(({ path }) => path === '/vitalingo/idiomas'));
  assert.equal(top('lluvia'), '/vitasoul/sonidos');
  assert.deepEqual(findPlaces(all, 'zzqq'), []);
  assert.deepEqual(findPlaces(all, '  '), []);
});

test('cada resultado abre una pantalla que existe y no se repite', () => {
  const routes = [...readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8').matchAll(/path="(\/[^"]*)"/g)].map(([, path]) => new RegExp(`^${path.replace(/:\w+(\([^)]*\))?/g, '[^/]+')}$`));
  for (const { path } of all) assert.ok(path === '/vitarun' || routes.some((route) => route.test(path.split('?')[0])), path);
  assert.equal(new Set(all.map(({ id }) => id)).size, all.length);
});
