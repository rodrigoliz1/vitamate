import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeOpenFoodFactsProduct } from '../src/providers/openFoodFacts.js';

// Ficha real de 7501006560527: sin nombre, porción sin unidad y sodio mal capturado.
const popcorn = { brands: 'ACT II', product_name: '', product_name_es: '', serving_size: '87', serving_quantity: null, nutriments: { 'energy-kcal_100g': 470, proteins_100g: 8, carbohydrates_100g: 52, fat_100g: 26, fiber_100g: 9, sugars_100g: 0, sodium_100g: 1244 } };

test('un sodio imposible no descarta el producto escaneado', () => {
  const food = normalizeOpenFoodFactsProduct('7501006560527', popcorn);
  assert.equal(food.sodiumPer100g, null);
  assert.equal(food.fiberPer100g, 9);
  assert.equal(food.caloriesPer100g, 470);
  assert.equal(food.qualityStatus, 'complete');
  assert.equal(food.name, 'Producto ACT II');
  assert.equal(food.servingWeightGrams, 87);
});

test('unos macronutrientes imposibles sí lo rechazan', () => {
  assert.equal(normalizeOpenFoodFactsProduct('7501006560527', { ...popcorn, nutriments: { ...popcorn.nutriments, proteins_100g: 800 } }).qualityStatus, 'rejected');
});

test('la porción en mililitros no se toma como gramos', () => {
  assert.equal(normalizeOpenFoodFactsProduct('7501055300075', { ...popcorn, serving_size: '355 ml', serving_quantity: 355, serving_quantity_unit: 'ml' }).servingWeightGrams, null);
});
