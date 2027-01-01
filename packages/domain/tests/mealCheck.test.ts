import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, assumedDays, buildWeeklyNutritionBalance, computeStreak, activeDayKeys, defaultRoutine, foodDay, localDateKey, mealQuestion, mealsByDay, planNotices, summarizeNutritionDay, type EngagementHistory, type MealEntry } from '../src/index.ts';

const NOW = new Date(2026, 11, 31, 10, 30); // jueves
const key = (offset: number) => localDateKey(addDays(NOW, offset));
const at = (offset: number, hour = 14) => { const date = addDays(NOW, offset); date.setHours(hour, 0, 0, 0); return date.toISOString(); };
const target = { status: 'calculated', calories: 2000, proteinG: 100, carbohydratesG: 200, fatG: 70 } as never as EngagementHistory['nutritionTarget'];
const profile = { preferredName: 'Ro', mealsPerDay: 3, weeklyTrainingDays: 3, coachStyle: 'calm', safetyFlags: [], completedAt: at(-30), weightKg: 70 } as never as EngagementHistory['profile'];
const meal = (offset: number, calories: number) => ({ id: `${offset}${calories}`, mealType: 'lunch', occurredAt: at(offset), calories, proteinG: calories / 20, carbohydratesG: 10, fatG: 5 }) as never as EngagementHistory['meals'][number];
const history = (patch: Partial<EngagementHistory> = {}): EngagementHistory => ({ profile, nutritionTarget: target, meals: [], workoutSessions: [], weightEntries: [], sleepEntries: [], ...patch });

test('un día pasado sin comidas se da por cumplido; hoy y lo anterior a la cuenta, no', () => {
  assert.equal(foodDay(history(), key(-1), NOW), 'assumed');
  assert.equal(foodDay(history(), key(0), NOW), 'open');
  assert.equal(foodDay(history(), key(-60), NOW), 'open');
  // El día en que se registró pudo empezar a media tarde.
  assert.equal(foodDay(history(), key(-30), NOW), 'open');
  assert.equal(foodDay(history({ meals: [meal(-1, 900)] }), key(-1), NOW), 'partial');
  assert.equal(foodDay(history({ meals: [meal(-1, 1950)] }), key(-1), NOW), 'complete');
  assert.equal(foodDay(history({ meals: [meal(-1, 3000)] }), key(-1), NOW), 'complete');
});
test('lo supuesto entra al balance de la semana, pero no da racha', () => {
  // Lunes y martes vacíos, miércoles registrado a medias.
  const mine = history({ meals: [meal(-1, 900)] });
  assert.deepEqual(assumedDays(mine, NOW), [key(-3), key(-2)]);
  const balance = buildWeeklyNutritionBalance(mine.meals, target, NOW, 2)!;
  assert.equal(balance.consumed.calories, 4900);
  assert.equal(balance.assumedDays, 2);
  assert.equal(computeStreak(activeDayKeys(history(), NOW), NOW).current, 0);
});
test('pregunta por ayer, luego por antier, y deja de preguntar al contestar', () => {
  assert.deepEqual(mealQuestion(history(), [], NOW), { day: key(-1), kind: 'empty', meals: 0, calories: 0, target: 2000 });
  assert.equal(mealQuestion(history({ meals: [meal(-1, 900)] }), [], NOW)?.kind, 'partial');
  assert.equal(mealQuestion(history(), [key(-1)], NOW)?.day, key(-2));
  assert.equal(mealQuestion(history(), [key(-1), key(-2)], NOW), null);
});
test('con una condición de salud nunca se mencionan calorías', () => {
  const careful = { ...profile, safetyFlags: ['eating_disorder'] } as EngagementHistory['profile'];
  assert.equal(mealQuestion(history({ profile: careful, meals: [meal(-1, 900)] }), [], NOW)?.calories, null);
});
test('los avisos preguntan a la mañana siguiente y se retiran al completar el día', () => {
  const food = (mine: EngagementHistory, now = NOW) => planNotices(mine, defaultRoutine(profile), now).filter(({ kind }) => kind === 'food').map(({ key: id, title }) => `${id} ${title}`);
  const tomorrow = key(1);
  assert.ok(food(history()).some((text) => text.includes(tomorrow) && text.includes('¿Qué comiste ayer?')));
  assert.ok(food(history({ meals: [meal(0, 500)] })).some((text) => text.includes(tomorrow) && text.includes('¿Te faltó')));
  assert.ok(!food(history({ meals: [meal(0, 1950)] })).some((text) => text.includes(tomorrow)));
  const early = new Date(2026, 11, 31, 8, 0);
  assert.ok(food(history(), early).some((text) => text.includes(key(0))));
  assert.ok(!food(history({ preferences: { mealDays: [key(-1)] } }), early).some((text) => text.includes(`food:day:${key(0)}`)));
});

test('las comidas se reparten por día una sola vez y al agregar una se ven los cambios', () => {
  const at = (day: string, hour: string) => new Date(`${day}T${hour}:00`).toISOString();
  const meal = (id: string, occurredAt: string): MealEntry => ({ id, occurredAt, createdAt: occurredAt, mealType: 'lunch', name: 'Comida', calories: 500, proteinG: 30, carbohydratesG: 50, fatG: 15, source: 'manual', confirmed: true });
  const first = [meal('a', at('2026-12-01', '23:59')), meal('b', at('2026-12-02', '00:01')), meal('c', at('2026-12-02', '14:00'))];
  assert.equal(mealsByDay(first), mealsByDay(first));
  assert.deepEqual([...mealsByDay(first)].map(([day, list]) => [day, list.length]), [['2026-12-01', 1], ['2026-12-02', 2]]);
  assert.equal(summarizeNutritionDay(first, '2026-12-02').calories, 1000);
  assert.equal(summarizeNutritionDay([...first, meal('d', at('2026-12-02', '20:00'))], '2026-12-02').calories, 1500);
  assert.equal(summarizeNutritionDay(first, '2026-12-03').calories, 0);
});
