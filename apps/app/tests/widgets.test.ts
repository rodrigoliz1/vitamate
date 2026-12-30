import assert from 'node:assert/strict';
import test from 'node:test';
import { appModules } from './helpers/modules.ts';

test('el resumen de los widgets trae lo que sigue, sin comidas ya registradas', async () => {
  const modules = await appModules();
  try {
    const { widgetSummary } = await modules.load<typeof import('../src/services/widgets.ts')>('/src/services/widgets.ts');
    const domain = await modules.load<typeof import('@vitamate/domain')>('@vitamate/domain');
    const now = new Date('2026-12-30T12:00:00');
    const profile = { preferredName: 'Ana', dateOfBirth: '1995-05-10', biologicalSexForCalculation: 'female', heightCm: 165, weightKg: 65, primaryGoal: 'recomposition', activityLevel: 'moderate', weeklyTrainingDays: 3, trainingMinutes: 50, equipment: '', dietaryPattern: 'omnivore', mealsPerDay: 4, cookingLevel: 'basic', favoriteFoods: [], dislikedFoods: [], allergies: [], preferredCuisines: [], availableCookingMinutes: 30, foodBudget: 'balanced', coachStyle: 'direct', safetyFlags: [], weeklyFoodBudgetMxn: 1200, mealPreparationPreference: 'cook_fresh', mealPrepStructure: 'same_by_meal', mealPrepRotationDays: 3, supplements: [], trainingPreference: 'gym', preferredSport: '', consents: {}, locale: 'es-MX', timezone: '', units: 'metric', completedAt: 'x' } as never;
    const nutritionTarget = domain.calculateNutritionTarget(profile, now);
    const meals = [{ id: 'm', name: 'Desayuno', mealType: 'breakfast', occurredAt: new Date('2026-12-30T08:00:00').toISOString(), calories: 500, proteinG: 30, carbohydratesG: 50, fatG: 15 }] as never[];
    const snapshot = { profile, nutritionTarget, meals, workoutSessions: [], weightEntries: [], sleepEntries: [], mealPlans: [domain.generateWeeklyMealPlan(profile, nutritionTarget, now)], workoutPlan: domain.generateStarterWorkoutPlan(profile, now) } as never;
    const summary = widgetSummary(snapshot, snapshot, { current: 4 }, new Set(['2026-12-29', '2026-12-30']), 0, now);
    const today = summary.meals.filter(({ at }) => at < Date.parse('2026-12-31T00:00:00'));
    assert.equal(today.length, 3);
    assert.ok(today.every(({ label }) => label !== 'Desayuno'));
    assert.equal(summary.meals.length, 3 + 4 * 4);
    assert.ok(summary.meals.every(({ image }) => image));
    assert.equal(summary.nutrition?.kcal, 500);
    assert.deepEqual([summary.training?.done, summary.training?.total, summary.training?.next], [0, 3, 'Cuerpo completo A']);
    assert.ok(JSON.stringify(summary).length < 8000);
  } finally { await modules.close(); }
});
