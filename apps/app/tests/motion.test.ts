import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toggleItem, windowOf } from '../src/media/grid.ts';

const photo = (id: string) => ({ id, video: false, seconds: 0 });
const film = (id: string) => ({ id, video: true, seconds: 8 });

test('un video va solo y las fotos conservan el orden en que se tocan', () => {
  let chosen = toggleItem([], photo('b'), 4);
  chosen = toggleItem(chosen, photo('a'), 4);
  assert.deepEqual(chosen.map(({ id }) => id), ['b', 'a']);
  assert.deepEqual(toggleItem(chosen, film('v'), 4).map(({ id }) => id), ['v']);
  assert.deepEqual(toggleItem([film('v')], photo('c'), 4).map(({ id }) => id), ['c']);
  assert.deepEqual(toggleItem(chosen, photo('b'), 4).map(({ id }) => id), ['a']);
});
test('al llegar al límite no cambia nada; con una sola, reemplaza', () => {
  const full = [photo('a'), photo('b')];
  assert.equal(toggleItem(full, photo('c'), 2), full);
  assert.deepEqual(toggleItem([photo('a')], photo('c'), 1).map(({ id }) => id), ['c']);
});
test('la cuadrícula sólo pinta lo que se ve', () => {
  assert.deepEqual(windowOf(0, 800, 100, 5_000), { from: 0, to: 14 });
  assert.deepEqual(windowOf(10_000, 800, 100, 5_000), { from: 94, to: 114 });
  assert.deepEqual(windowOf(499_800, 800, 100, 5_000), { from: 4_992, to: 5_000 });
  assert.deepEqual(windowOf(0, 800, 0, 10), { from: 0, to: 0 });
});
