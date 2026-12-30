import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildWeeklyGroceryList, calculateNutritionTarget, closestRecipeId, FOOD_ENGLISH, foodById, generateWeeklyMealPlan, MEAL_PLAN_VERSION, mealAlternatives, planWeeklyCost, RECIPE_ENGLISH, RECIPES, referenceGroceryEstimate, refreshWeeklyMealPlan, summarizeGrocery, type MealPlanOption, type UserProfile, type WeeklyMealPlan } from '../src/index.ts';

const now = new Date('2026-12-30T12:00:00-06:00');
const profile: UserProfile = {
  preferredName: 'Prueba', dateOfBirth: '1995-05-10', biologicalSexForCalculation: 'male', heightCm: 176, weightKg: 78,
  primaryGoal: 'recomposition', activityLevel: 'moderate', weeklyTrainingDays: 4, trainingMinutes: 50, equipment: '',
  dietaryPattern: 'omnivore', mealsPerDay: 4, cookingLevel: 'intermediate', favoriteFoods: [], dislikedFoods: [],
  allergies: [], preferredCuisines: ['Mexicana'], availableCookingMinutes: 35, foodBudget: 'balanced', coachStyle: 'direct', safetyFlags: [],
  weeklyFoodBudgetMxn: 1400, mealPreparationPreference: 'cook_fresh', mealPrepStructure: 'same_by_meal', mealPrepRotationDays: 3,
  supplements: [], trainingPreference: 'gym', preferredSport: '',
  consents: { terms: true, privacy: true, ai: true }, locale: 'es-MX', timezone: 'America/Mexico_City', units: 'metric', completedAt: '2026-07-13T00:00:00.000Z',
};
const menu = (changes: Partial<UserProfile> = {}, prices = {}) => {
  const person = { ...profile, ...changes };
  const target = calculateNutritionTarget(person, now);
  return { person, target, plan: generateWeeklyMealPlan(person, target, now, {}, prices) };
};
const slots = (plan: WeeklyMealPlan) => plan.days.flatMap((day) => day.plan.meals);
const everyOption = (person: UserProfile, plan: WeeklyMealPlan): MealPlanOption[] => [...slots(plan).flatMap(({ options }) => options), ...slots(plan).slice(0, 4).flatMap(({ id }) => mealAlternatives(person, plan, id))];

test('una alergia nunca se relaja: ni en el menú, ni en la segunda opción, ni al cambiar', () => {
  const cases = { lactosa: 'dairy', gluten: 'gluten', huevo: 'egg', cacahuate: 'peanut', nueces: 'nuts', pescado: 'fish', mariscos: 'shellfish', soya: 'soy' };
  for (const [allergy, allergen] of Object.entries(cases)) {
    const { person, plan } = menu({ allergies: [allergy] });
    const options = everyOption(person, plan);
    assert.ok(options.length > 28, allergy);
    for (const option of options) for (const item of option.items!) if (item) assert.ok(!foodById(item.foodId)!.allergens?.includes(allergen as never), `${allergy}: ${option.name} lleva ${item.foodId}`);
  }
  const hidden: Array<[string, RegExp]> = [['soy alérgico a la fresa', /fresa|frutos rojos/i], ['arándanos', /frutos rojos/i], ['maíz', /maíz|tostadas? horneada|elote|palomero/i], ['cítricos', /lim[oó]n/i], ['tomate', /jitomate/i], ['strawberries', /fresa|frutos rojos/i]];
  for (const [allergy, words] of hidden) {
    const { person, plan } = menu({ allergies: [allergy] });
    assert.ok(slots(plan).length > 0, allergy);
    for (const option of everyOption(person, plan)) assert.doesNotMatch([option.name, ...option.ingredients, ...option.steps, option.seasonings].join(), words, `${allergy}: ${option.name}`);
  }
});

test('respeta el tipo de alimentación también en las alternativas', () => {
  const banned = { vegan: ['meat', 'fish', 'egg', 'dairy', 'honey'], vegetarian: ['meat', 'fish'], pescatarian: ['meat'] };
  for (const [dietaryPattern, sources] of Object.entries(banned)) {
    const { person, plan } = menu({ dietaryPattern: dietaryPattern as UserProfile['dietaryPattern'] });
    for (const option of everyOption(person, plan)) for (const item of option.items!) if (item) assert.ok(!sources.includes(foodById(item.foodId)!.source), `${dietaryPattern}: ${option.name}`);
  }
});

test('si no quedan recetas seguras lo dice, no inventa un menú', () => {
  const { plan } = menu({ dietaryPattern: 'vegan', allergies: ['soya', 'gluten', 'avena', 'plátano', 'papaya', 'frijol', 'lentejas', 'garbanzo', 'maíz', 'quinoa', 'manzana', 'cacahuate'] });
  assert.equal(slots(plan).length, 0);
  assert.match(plan.days[0].plan.note, /no encontramos recetas seguras/);
});

test('el menú cabe en el presupuesto y cubre la meta del día', () => {
  for (const weeklyFoodBudgetMxn of [700, 1000, 1400, 2500]) {
    const { plan, target } = menu({ weeklyFoodBudgetMxn });
    assert.ok(planWeeklyCost(plan) <= weeklyFoodBudgetMxn, `$${weeklyFoodBudgetMxn} → $${planWeeklyCost(plan)}`);
    for (const day of plan.days) {
      const total = day.plan.meals.reduce((sum, { options: [option] }) => ({ kcal: sum.kcal + option.calories, protein: sum.protein + option.proteinG }), { kcal: 0, protein: 0 });
      assert.ok(Math.abs(total.kcal / target.calories! - 1) < 0.08, `${day.label}: ${total.kcal} kcal`);
      assert.ok(total.protein / target.proteinG! > 0.9, `${day.label}: ${total.protein} g`);
      assert.equal(new Set(day.plan.meals.map(({ options: [option] }) => option.id)).size, day.plan.meals.length, 'sin platillos repetidos el mismo día');
    }
  }
});

test('con precios más altos de la ciudad vuelve a acomodar el menú', () => {
  const pricey = Object.fromEntries(['chickenBreast', 'salmon', 'beef', 'shrimp'].flatMap((id) => (foodById(id) ? [[id, foodById(id)!.price * 2]] : [])));
  const { plan } = menu({ weeklyFoodBudgetMxn: 1000 }, pricey);
  assert.ok(planWeeklyCost(plan, pricey) <= 1000);
});

test('cada receta tiene foto, traducción completa y macros que cuadran', () => {
  for (const recipe of RECIPES) {
    assert.ok(existsSync(fileURLToPath(new URL(`../../../apps/app/public/media/meals/${recipe.id}.webp`, import.meta.url))), `falta la foto de ${recipe.id}`);
    for (const text of [recipe.name, recipe.seasonings, ...recipe.steps]) if (text) assert.ok(RECIPE_ENGLISH[text], `sin inglés: ${text}`);
    for (const { food } of recipe.ingredients) assert.ok(FOOD_ENGLISH[foodById(food)!.name], `sin inglés: ${food}`);
  }
  const { plan } = menu();
  for (const { options } of slots(plan)) for (const option of options) {
    const fromMacros = option.proteinG * 4 + option.carbohydratesG * 4 + option.fatG * 9;
    assert.ok(Math.abs(fromMacros / option.calories - 1) < 0.17, `${option.name}: ${option.calories} kcal vs ${fromMacros}`);
  }
});

test('la lista del súper junta cantidades y su total coincide con el costo del menú', () => {
  const { plan, person } = menu();
  const { items, seasonings } = buildWeeklyGroceryList(plan);
  assert.equal(new Set(items.map(({ id }) => id)).size, items.length);
  assert.ok(seasonings.length > 0);
  const estimate = referenceGroceryEstimate({ city: 'Guadalajara', state: 'Jalisco', periodDays: 7, people: 1, weekStart: plan.weekStart, weeklyBudgetMxn: person.weeklyFoodBudgetMxn, items });
  assert.equal(estimate.items.filter(({ unavailable }) => unavailable).length, 0);
  assert.ok(Math.abs(estimate.weekTotalMxn! - planWeeklyCost(plan)) <= 2);
  assert.equal(summarizeGrocery(estimate.items).weekTotalMxn, estimate.weekTotalMxn);
  const rest = buildWeeklyGroceryList(plan, {}, '2026-12-30').items;
  assert.ok(rest.reduce((sum, { quantity }) => sum + quantity, 0) < items.reduce((sum, { quantity }) => sum + quantity, 0));
});

test('un menú de la versión anterior se renueva sin tocar lo ya vivido ni lo registrado hoy', () => {
  const { plan: next, person, target } = menu();
  const old = structuredClone(generateWeeklyMealPlan({ ...person, weeklyFoodBudgetMxn: 700 }, target, now)) as WeeklyMealPlan;
  delete old.version;
  const todaySlot = old.days[2].plan.meals[0];
  const merged = refreshWeeklyMealPlan(old, next, now, new Set([todaySlot.id]));
  assert.equal(merged.version, MEAL_PLAN_VERSION);
  assert.deepEqual(merged.days.slice(0, 2), old.days.slice(0, 2));
  assert.deepEqual(merged.days[2].plan.meals[0], todaySlot);
  assert.deepEqual(merged.days[4].plan.meals.map(({ options }) => options[0].id), next.days[4].plan.meals.map(({ options }) => options[0].id));
});

test('un platillo de VITACOACH usa la foto de la receta más parecida', () => {
  assert.equal(closestRecipeId({ id: 'coach-1', name: 'Tacos de pescado con aguacate', ingredients: ['150 g de tilapia', '3 tortilla de maíz', '40 g de aguacate'], mealType: 'lunch' }), 'fish-tacos');
});
