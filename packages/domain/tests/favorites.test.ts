import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeeklyGroceryList, calculateNutritionTarget, dayTotals, dishConflicts, dishServing, favoriteIdOf, generateWeeklyMealPlan, servingText, weekWithDishes, type DishVersion, type FavoriteDish, type UserProfile } from '../src/index.ts';

const now = new Date('2026-12-28T12:00:00-06:00');
const profile: UserProfile = {
  preferredName: 'Prueba', dateOfBirth: '1995-05-10', biologicalSexForCalculation: 'male', heightCm: 176, weightKg: 78,
  primaryGoal: 'recomposition', activityLevel: 'moderate', weeklyTrainingDays: 4, trainingMinutes: 50, equipment: '',
  dietaryPattern: 'omnivore', mealsPerDay: 4, cookingLevel: 'intermediate', favoriteFoods: [], dislikedFoods: [],
  allergies: [], preferredCuisines: ['Mexicana'], availableCookingMinutes: 35, foodBudget: 'balanced', coachStyle: 'direct', safetyFlags: [],
  weeklyFoodBudgetMxn: 1400, mealPreparationPreference: 'cook_fresh', mealPrepStructure: 'same_by_meal', mealPrepRotationDays: 3,
  supplements: [], trainingPreference: 'gym', preferredSport: '',
  consents: { terms: true, privacy: true, ai: true }, locale: 'es-MX', timezone: 'America/Mexico_City', units: 'metric', completedAt: '2026-07-13T00:00:00.000Z',
};
const pizza: DishVersion = { name: 'Pizza de pepperoni', calories: 1_180, proteinG: 48, carbohydratesG: 132, fatG: 50, count: 4, unit: 'rebanadas', ingredients: ['4 rebanadas de pizza de pepperoni'], steps: [], prepMinutes: 0, difficulty: 'basic', note: '' };
const light: DishVersion = { name: 'Pizza de coliflor', calories: 560, proteinG: 42, carbohydratesG: 44, fatG: 24, count: 1, unit: 'pizza individual', ingredients: ['300 g de coliflor', '90 g de queso panela'], steps: ['Hornea la base.'], prepMinutes: 40, difficulty: 'basic', note: '' };
const dish = (changes: Partial<FavoriteDish> = {}): FavoriteDish => ({ id: 'a1b2', createdAt: now.toISOString(), name: 'Pizza', place: 'La esquina', recipe: '', mealType: 'dinner', weekday: 4, choice: 'original', original: pizza, alternative: light, ...changes });
const target = calculateNutritionTarget(profile, now);
const plan = generateWeeklyMealPlan(profile, target, now);

for (const [name, weight, sex] of [['un hombre de 78 kg', 78, 'male'], ['una mujer de 55 kg', 55, 'female'], ['alguien de 110 kg', 110, 'male']] as const) for (const choice of ['original', 'alternative'] as const) test(`el día del antojo sigue en la meta: ${name}, ${choice}`, () => {
  const person = { ...profile, weightKg: weight, biologicalSexForCalculation: sex } as UserProfile;
  const goal = calculateNutritionTarget(person, now);
  const base = generateWeeklyMealPlan(person, goal, now);
  for (const mealType of ['breakfast', 'lunch', 'dinner'] as const) {
    const next = weekWithDishes(base, base, [dish({ choice, mealType })], person, goal, now);
    const day = next.days[4];
    const total = dayTotals(day);
    assert.ok(Math.abs(total.calories - goal.calories!) <= goal.calories! * .07, `${mealType}: ${total.calories} de ${goal.calories}`);
    assert.ok(total.proteinG >= goal.proteinG! * .78, `${mealType}: ${total.proteinG} g de ${goal.proteinG}`);
    const slot = day.plan.meals.find((item) => favoriteIdOf(item.options[0]) === 'a1b2')!;
    assert.equal(slot.mealType, mealType);
    assert.equal(favoriteIdOf(slot.options[1]), null);
    next.days.forEach((item, index) => { if (index !== 4) assert.equal(item, base.days[index]); });
  }
});

test('la porción se sirve en unidades enteras y no se lleva el día', () => {
  assert.equal(dishServing(pizza, 2_400), 4);
  assert.equal(dishServing(pizza, 1_700), 3);
  assert.equal(dishServing({ ...pizza, calories: 5_000 }, 1_600), 1);
  assert.equal(dishServing({ ...light, calories: 1_300 }, 1_800), .75);
  assert.equal(servingText(1.5), '1½'); assert.equal(servingText(.75), '¾'); assert.equal(servingText(3), '3');
});

test('ponerlo dos veces no cambia nada y quitarlo devuelve el menú', () => {
  const once = weekWithDishes(plan, plan, [dish()], profile, target, now);
  assert.deepEqual(weekWithDishes(once, plan, [dish()], profile, target, now), once);
  assert.deepEqual(weekWithDishes(once, plan, [], profile, target, now), plan);
  const moved = weekWithDishes(once, plan, [dish({ weekday: 5 })], profile, target, now);
  assert.deepEqual(moved.days[4], plan.days[4]);
  assert.ok(moved.days[5].plan.meals.some(({ options }) => favoriteIdOf(options[0])));
});

test('lo ya registrado y los días que pasaron no se tocan', () => {
  const friday = new Date('2027-01-01T18:00:00-06:00');
  const [breakfast, , , dinner] = plan.days[4].plan.meals;
  const next = weekWithDishes(plan, plan, [dish(), dish({ id: 'zz', weekday: 1 })], profile, target, friday, new Set([breakfast.id]));
  assert.equal(next.days[1], plan.days[1]);
  assert.deepEqual(next.days[4].plan.meals[0], breakfast);
  assert.ok(favoriteIdOf(next.days[4].plan.meals.find(({ id }) => id === dinner.id)!.options[0]));
});

test('dos antojos el mismo día caen en comidas distintas', () => {
  const next = weekWithDishes(plan, plan, [dish({ choice: 'alternative' }), dish({ id: 'b2', choice: 'alternative' })], profile, target, now);
  assert.equal(next.days[4].plan.meals.filter(({ options }) => favoriteIdOf(options[0])).length, 2);
});

test('lo que se compra hecho no va a la lista del súper; la alternativa sí', () => {
  const names = (choice: FavoriteDish['choice']) => { const list = buildWeeklyGroceryList(weekWithDishes(plan, plan, [dish({ choice })], profile, target, now)); return [...list.items.map(({ name }) => name), ...list.seasonings].join(' ').toLowerCase(); };
  assert.ok(!names('original').includes('pizza'));
  assert.ok(names('alternative').includes('coliflor'));
});

test('sin meta calculada el plan no cambia y las alergias se detectan', () => {
  assert.deepEqual(weekWithDishes(plan, plan, [dish()], profile, null, now).days[4], plan.days[4]);
  assert.deepEqual(dishConflicts({ allergies: ['camarón', 'nuez'] }, { name: 'Pasta', ingredients: ['120 g de camarones'] }), ['camarón']);
  assert.deepEqual(dishConflicts({ allergies: ['lactosa'] }, { name: 'Ensalada', ingredients: ['120 g de camarones'] }), []);
  assert.deepEqual(dishConflicts({ allergies: ['lactosa', 'gluten', 'huevo'] }, pizza), ['gluten']);
  assert.deepEqual(dishConflicts({ allergies: ['lactosa', 'gluten'] }, light), ['lactosa']);
  assert.deepEqual(dishConflicts({ allergies: ['almendras', 'lactosa'] }, { name: 'Licuado', ingredients: ['250 ml de leche de almendra'] }), ['almendras']);
});
