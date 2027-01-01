import assert from 'node:assert/strict';
import test from 'node:test';
import { usualMeals, type MealEntry } from '../src/index.ts';

const now = new Date(2027, 0, 10, 9, 0);
const meal = (name: string, daysAgo: number, mealType: MealEntry['mealType'] = 'breakfast', more: Partial<MealEntry> = {}): MealEntry => { const at = new Date(now.getTime() - daysAgo * 86_400_000 - 60_000).toISOString(); return { id: `${name}-${daysAgo}`, occurredAt: at, createdAt: at, mealType, name, calories: 300, proteinG: 10, carbohydratesG: 30, fatG: 8, source: 'manual', confirmed: true, ...more }; };
const names = (list: MealEntry[]) => usualMeals(list, 'breakfast', now).map(({ name }) => name);

test('primero lo que come a esta hora y con su registro más reciente', () => {
  const list = [meal('Cena', 1, 'dinner'), meal('Cena', 2, 'dinner'), meal('Cena', 3, 'dinner'), meal('Avena', 2), meal('avena ', 5)];
  assert.deepEqual(names(list), ['Avena', 'Cena']);
});
test('no repite lo ya registrado en esta comida, lo de una sola vez ni lo del plan', () => {
  assert.deepEqual(names([meal('Avena', 0), meal('Avena', 1)]), []);
  assert.deepEqual(names([meal('Pastel', 9)]), []);
  assert.deepEqual(names([meal('Pastel', 1)]), ['Pastel']);
  assert.deepEqual(names([meal('Menú', 1, 'breakfast', { planSlotId: 'a' }), meal('Menú', 2, 'breakfast', { planSlotId: 'a' })]), []);
  assert.deepEqual(names([meal('Vieja', 60), meal('Vieja', 61)]), []);
});
