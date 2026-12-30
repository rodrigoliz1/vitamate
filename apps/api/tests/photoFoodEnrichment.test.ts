import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalQuery, isPlausibleMatch, nameMatchScore } from '../src/services/photoFoodEnrichment.js';
import type { NormalizedFood } from '../src/types.js';

const food = (name: string, brand: string | null = null) => ({ name, brand }) as NormalizedFood;

test('un tomate de la foto no se convierte en tomate deshidratado', () => {
  assert.equal(isPlausibleMatch(9, 300), false);
  assert.ok(nameMatchScore('tomate', food('Tomate')) > nameMatchScore('tomate', food('TOMATE DESHIDRATADO', 'SAN MIGUEL')));
});

test('acepta el alimento base aunque la porción sea ligera', () => {
  assert.equal(isPlausibleMatch(20, 29), true);
  assert.equal(isPlausibleMatch(155, 143), true);
  assert.equal(isPlausibleMatch(400, 120), false);
  assert.ok(nameMatchScore('huevo', food('Huevo entero cocido')) >= 0.5);
  assert.ok(nameMatchScore('tortilla', food('Tortilla de maíz')) >= 0.5);
});

test('un platillo no se reduce a uno de sus ingredientes', () => {
  assert.equal(canonicalQuery('Ensalada César con pollo'), null);
  assert.equal(canonicalQuery('Arroz con leche'), null);
  assert.equal(canonicalQuery('Pollo a la plancha'), 'pechuga de pollo');
  assert.equal(canonicalQuery('Arroz blanco'), 'arroz blanco');
  assert.equal(canonicalQuery('Tortillas de maíz'), 'tortilla de maíz');
});
