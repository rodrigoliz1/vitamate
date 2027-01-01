import assert from 'node:assert/strict';
import test from 'node:test';
import { appModules } from './helpers/modules.ts';

test('el reloj recibe lo justo y sus comidas entran igual que las del iPhone', async () => {
  const modules = await appModules();
  try {
    const { widgetSummary } = await modules.load<typeof import('../src/services/widgets.ts')>('/src/services/widgets.ts');
    const { watchDay, mealFromWatch } = await modules.load<typeof import('../src/services/watch.ts')>('/src/services/watch.ts');
    const domain = await modules.load<typeof import('@vitamate/domain')>('@vitamate/domain');
    const now = new Date('2026-12-30T12:00:00');
    const profile = { preferredName: 'Ana', dateOfBirth: '1995-05-10', biologicalSexForCalculation: 'female', heightCm: 165, weightKg: 65, primaryGoal: 'recomposition', activityLevel: 'moderate', weeklyTrainingDays: 3, trainingMinutes: 50, equipment: '', dietaryPattern: 'omnivore', mealsPerDay: 4, cookingLevel: 'basic', favoriteFoods: [], dislikedFoods: [], allergies: [], preferredCuisines: [], availableCookingMinutes: 30, foodBudget: 'balanced', coachStyle: 'direct', safetyFlags: [], weeklyFoodBudgetMxn: 1200, mealPreparationPreference: 'cook_fresh', mealPrepStructure: 'same_by_meal', mealPrepRotationDays: 3, supplements: [], trainingPreference: 'gym', preferredSport: '', consents: {}, locale: 'es-MX', timezone: '', units: 'metric', completedAt: 'x' } as never;
    const nutritionTarget = domain.calculateNutritionTarget(profile, now);
    const meal = (id: string, day: string, name: string, mealType: string) => ({ id, name, mealType, occurredAt: new Date(`${day}T08:00:00`).toISOString(), calories: 300, proteinG: 20, carbohydratesG: 30, fatG: 10, quantityGrams: 150, source: 'catalog', confirmed: true, createdAt: '' });
    const meals = [meal('a', '2026-12-30', 'Huevos', 'breakfast'), meal('b', '2026-12-28', 'Ensalada', 'lunch'), meal('c', '2026-12-27', 'Ensalada', 'lunch')];
    const mealPlans = [domain.generateWeeklyMealPlan(profile, nutritionTarget, now)];
    const snapshot = { profile, nutritionTarget, meals, workoutSessions: [], weightEntries: [], sleepEntries: [], mealPlans, workoutPlan: domain.generateStarterWorkoutPlan(profile, now) } as never;
    const summary = widgetSummary(snapshot, snapshot, { current: 1 }, new Set(), 0, now);
    const day = watchDay(snapshot, summary, 'yo', true, ['w'], now);

    assert.equal(day.nutrition?.kcal, 300);
    assert.deepEqual(day.slots.filter(({ done }) => done).map(({ type }) => type), ['breakfast']);
    assert.deepEqual(day.order.lunch, ['b', 'a']);
    assert.ok(Object.values(day.order).flat().every((id) => day.usual.some((food) => food.id === id)));
    assert.ok(day.plan.length > 4 && day.plan.every((food) => food.day! >= '2026-12-30'));
    assert.deepEqual(watchDay(snapshot, summary, 'yo', false, [], now).plan, [], 'el plan es de Premium');
    assert.ok(JSON.stringify(day).length < 20_000);

    const send = (food: unknown, portion = 1, at = '2026-12-30T20:00:00Z') => ({ kind: 'meal', id: 'w', owner: 'yo', meal: JSON.stringify({ id: 'w', owner: 'yo', type: 'lunch', at, portion, food }) });
    const state = { meals, mealPlans } as never;
    const usual = mealFromWatch(send(day.usual.find(({ id }) => id === 'b'), 1.5), state)!;
    assert.deepEqual([usual.entry.id, usual.entry.name, usual.entry.calories, usual.entry.proteinG, usual.entry.quantityGrams, usual.entry.source], ['w', 'Ensalada', 450, 30, 225, 'catalog']);
    const planned = mealFromWatch(send(day.plan[0]), state)!;
    assert.equal(planned.choose?.slotId, day.plan[0].planSlotId);
    assert.equal(planned.entry.planOptionId, day.plan[0].planOptionId);
    assert.equal(mealFromWatch(send(day.plan[0]), { meals: [{ ...meals[0], planSlotId: day.plan[0].planSlotId }], mealPlans } as never), null, 'no se registra dos veces');
    for (const bad of [send(null), send(day.usual[0], 0), send({ ...day.usual[0], kcal: -1 }), send(day.usual[0], 1, 'x'), { ...send(null), meal: '{' }]) assert.equal(mealFromWatch(bad, state), null);
  } finally { await modules.close(); }
});
