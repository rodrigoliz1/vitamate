import { localDateKey, startOfLocalWeek, type DailyMealPlan, type DailyMealPlanSlot, type DailyNutritionSummary, type MealPlanOption, type MealType, type NutritionTarget, type UserProfile, type WeeklyMealPlan } from '../index.js';
import { allergensFrom, foodById, FOODS, mentions, type Allergen, type Food } from './foods.js';
import { fitPortion, optionFromPortion, portionCost, unitPrice, type Portion, type PriceBook } from './portions.js';
import { planWeeklyCost } from './grocery.js';
import { RECIPES, type Recipe } from './recipes.js';

/** Sube cuando cambia la forma de armar el menú: la semana en curso se rehace al actualizar la app. */
export const MEAL_PLAN_VERSION = 'menu-2';

const DISTRIBUTIONS: Record<number, number[]> = {
  2: [0.45, 0.55], 3: [0.3, 0.4, 0.3], 4: [0.25, 0.35, 0.13, 0.27], 5: [0.23, 0.3, 0.1, 0.27, 0.1], 6: [0.21, 0.08, 0.28, 0.1, 0.25, 0.08],
};
const MEAL_TYPES: Record<number, MealType[]> = {
  2: ['breakfast', 'dinner'], 3: ['breakfast', 'lunch', 'dinner'], 4: ['breakfast', 'lunch', 'snack', 'dinner'],
  5: ['breakfast', 'lunch', 'snack', 'dinner', 'snack'], 6: ['breakfast', 'snack', 'lunch', 'snack', 'dinner', 'snack'],
};
const LABELS: Record<MealType, string> = { breakfast: 'Desayuno', lunch: 'Comida', dinner: 'Cena', snack: 'Colación' };
const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const REVIEW_NOTE = 'Se requiere completar o revisar profesionalmente el perfil antes de crear un plan alimenticio personalizado.';
const FRESH_NOTE = 'Las cantidades son por persona y un punto de partida calculado. Ajusta por hambre, tolerancia y progreso; verifica etiquetas y alérgenos.';
const NO_RECIPES_NOTE = 'Con tus alergias y tu tipo de alimentación no encontramos recetas seguras suficientes. Pide a VITACOACH o a un profesional un menú a tu medida.';

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  return (result >>> 0) / 4294967296;
}

// ---------- Qué puede comer esta persona ----------
const recipeFoods = (recipe: Recipe): Food[] => recipe.ingredients.map(({ food }) => FOODS[food]);
const SYNONYMS: Array<[RegExp, string]> = [
  [/puerco|pork/i, 'cerdo'], [/carne roja|red meat/i, 'res cerdo'], [/\bcarnes?\b|\bmeat\b/i, 'res cerdo pollo pavo'], [/tomate rojo/i, 'jitomate'], [/mariscos?|seafood/i, 'camarón tilapia salmón atún'], [/pescados?|\bfish\b/i, 'tilapia salmón atún'],
  // Alimentos que van dentro de otro o que se conocen con otro nombre.
  [/fresa|strawberr|frambuesa|raspberr|\bmoras?\b|zarzamora|blackberr|ar[aá]ndano|blueberr|\bberr(y|ies)\b/i, 'fresa frutos rojos'], [/ma[ií]z|\bcorn\b/i, 'maíz tostada elote palomero'],
  [/\btomates?\b|\btomato/i, 'jitomate'], [/c[ií]tricos?|citrus/i, 'limón'], [/legumin|legumbre|legume/i, 'frijoles garbanzos lentejas soya edamame ejotes cacahuate'],
  [/hongos?|\bsetas?\b|fungi/i, 'champiñón'], [/repollo/i, 'col'], [/picante|spicy/i, 'chile chipotle'], [/\baves?\b|poultry/i, 'pollo pavo'],
];
export const foodWords = (notes: readonly string[] = []) => notes.flatMap((note) => [note, ...SYNONYMS.filter(([words]) => words.test(note)).map(([, extra]) => extra)]);

/** Alergias y tipo de alimentación: nunca se flexibilizan. */
export function isSafeRecipe(recipe: Recipe, profile: UserProfile, allergens: Set<Allergen> = allergensFrom(profile.allergies ?? [])): boolean {
  const foods = recipeFoods(recipe);
  const banned: Record<UserProfile['dietaryPattern'], string[]> = {
    omnivore: [], other: [], pescatarian: ['meat'], vegetarian: ['meat', 'fish'], vegan: ['meat', 'fish', 'egg', 'dairy', 'honey'],
  };
  if (foods.some(({ source, allergens: own }) => banned[profile.dietaryPattern].includes(source) || own.some((item) => allergens.has(item)))) return false;
  const notes = foodWords(profile.allergies);
  return !mentions(notes, ...foods.map(({ name }) => name), ...(recipe.seasonings ? [recipe.seasonings] : []));
}

export function candidatesFor(mealType: MealType, profile: UserProfile, needed: number): Recipe[] {
  const allergens = allergensFrom(profile.allergies ?? []);
  const dislikes = foodWords(profile.dislikedFoods);
  const minutes = Math.max(5, profile.availableCookingMinutes ?? 30);
  const safe = RECIPES.filter((recipe) => isSafeRecipe(recipe, profile, allergens));
  const typed = safe.filter((recipe) => recipe.mealTypes.includes(mealType));
  const liked = typed.filter((recipe) => !mentions(dislikes, recipe.name, ...recipeFoods(recipe).map(({ name }) => name)));
  const skilled = liked.filter((recipe) => profile.cookingLevel !== 'basic' || recipe.difficulty === 'basic');
  const keeps = (recipe: Recipe) => profile.mealPreparationPreference !== 'meal_prep' || recipe.keepsDays >= 3;
  // Lo ideal primero; si no alcanza para dar variedad, se cede en comodidad y al final en gustos.
  const quickest = [...skilled].sort((a, b) => a.prepMinutes - b.prepMinutes).slice(0, needed);
  const steps = [
    skilled.filter((recipe) => recipe.prepMinutes <= minutes && keeps(recipe)),
    skilled.filter((recipe) => recipe.prepMinutes <= minutes),
    skilled.filter((recipe) => recipe.prepMinutes <= minutes || quickest.includes(recipe)), liked, typed,
    mealType === 'snack' ? safe.filter((recipe) => recipe.prepMinutes <= 15) : safe,
  ];
  return steps.find((list, index) => list.length >= (index < 2 ? needed : 2)) ?? steps[5];
}

// ---------- Metas por comida ----------
type Ready = { calories: number; proteinG: number; carbohydratesG: number; fatG: number };
export const MACRO_KEYS = ['calories', 'proteinG', 'carbohydratesG', 'fatG'] as const;
export const readyTarget = (target: NutritionTarget | null): Ready | null =>
  target?.status === 'calculated' && target.calories !== null && target.proteinG !== null && target.carbohydratesG !== null && target.fatG !== null
    ? { calories: target.calories, proteinG: target.proteinG, carbohydratesG: target.carbohydratesG, fatG: target.fatG } : null;

function slotTargets(target: Ready, shares: number[]): DailyNutritionSummary[] {
  const left = { ...target };
  return shares.map((share, index) => Object.fromEntries(MACRO_KEYS.map((key) => {
    const value = index === shares.length - 1 ? left[key] : Math.round(target[key] * share);
    left[key] -= value;
    return [key, value];
  })) as unknown as DailyNutritionSummary);
}

// ---------- La semana ----------
/** Fruta de acompañamiento que sí puede comer y no le disgusta. */
export function fruitFor(profile: UserProfile): (foodId: string) => boolean {
  const avoid = [...(profile.allergies ?? []), ...(profile.dislikedFoods ?? [])];
  return (foodId) => !mentions(avoid, foodById(foodId)!.name, 'fruta');
}

interface Choice { recipe: Recipe; portion: Portion; quality: number; main: string }
/** Una comida por decidir; en meal prep la misma decisión cubre varios días. */
interface Decision { block: number; slot: number; mealType: MealType; days: number; choices: Choice[]; picked: number }

const mainOf = (recipe: Recipe): string => recipe.ingredients.find(({ role }) => role === 'P')?.food ?? recipe.id;
/** Repetir cansa, pero cocinar 28 platillos distintos no es vida: se busca un punto medio. */
const REPEAT: Record<MealType, number> = { breakfast: 5, lunch: 24, dinner: 18, snack: 3 };
const NEXT_DAY: Record<MealType, number> = { breakfast: 10, lunch: 40, dinner: 40, snack: 5 };

function rate(recipe: Recipe, portion: Portion, profile: UserProfile, seed: string): number {
  const likes = foodWords(profile.favoriteFoods);
  const foods = recipeFoods(recipe).map(({ name }) => name);
  return 100 - portion.error * 55
    + (likes.length && mentions(likes, recipe.name, ...foods) ? 16 : 0)
    + (mentions(profile.preferredCuisines ?? [], recipe.cuisine) ? 7 : 0)
    + hash(`${seed}:${recipe.id}`) * 16;
}

// Para probar miles de semanas en milisegundos, cada alimento es una posición en un arreglo.
const FOOD_IDS = Object.keys(FOODS);
const FOOD_LIST = FOOD_IDS.map((id) => foodById(id)!);
type Needs = Float64Array;

function addNeeds(needs: Needs, { recipe, portion }: Choice, days: number): void {
  const add = (id: string, amount: number) => { const index = FOOD_IDS.indexOf(id); needs[index] += amount * FOOD_LIST[index].buyFactor * days; };
  recipe.ingredients.forEach(({ food }, index) => add(food, portion.amounts[index]));
  if (portion.side) add(portion.side.foodId, portion.side.amount);
}
const needsOf = (decisions: Decision[]): Needs => {
  const needs = new Float64Array(FOOD_IDS.length);
  for (const { choices, picked, days } of decisions) addNeeds(needs, choices[picked], days);
  return needs;
};
/** Costo de la compra y cuántos productos frescos lleva la lista. */
function basketOf(needs: Needs, unit: number[]): { cost: number; products: number } {
  let cost = 0; let products = 0;
  for (let index = 0; index < needs.length; index += 1) {
    if (needs[index] < 1e-6) continue;
    const food = FOOD_LIST[index];
    if (!food.pantry) products += 1;
    cost += (food.pantry ? needs[index] : Math.ceil(needs[index] / food.pack - 1e-6) * food.pack) * unit[index];
  }
  return { cost, products };
}
const unitPrices = (prices: PriceBook) => FOOD_IDS.map((id) => unitPrice(id, prices));

/** Qué tan buena es la semana completa: gusto y nutrición, variedad y que quepa en el presupuesto. */
function weekScore(decisions: Decision[], { cost, products }: { cost: number; products: number }, budget: number, thrift: number): number {
  let score = 0;
  const uses = new Map<string, Array<{ block: number; mealType: MealType }>>();
  const mains = new Map<string, number>();
  const blocks = new Map<number, Choice[]>();
  for (const { block, mealType, choices, picked } of decisions) {
    const choice = choices[picked];
    score += choice.quality;
    uses.set(choice.recipe.id, [...(uses.get(choice.recipe.id) ?? []), { block, mealType }]);
    if (mealType !== 'snack') mains.set(choice.main, (mains.get(choice.main) ?? 0) + 1);
    blocks.set(block, [...(blocks.get(block) ?? []), choice]);
  }
  for (const list of uses.values()) for (let index = 1; index < list.length; index += 1) {
    const gap = list[index].block - list[index - 1].block;
    score -= REPEAT[list[index].mealType] * index + (gap === 0 ? 400 : gap === 1 ? NEXT_DAY[list[index].mealType] : 0);
  }
  for (const count of mains.values()) if (count > 3) score -= (count - 3) * 9;
  // La misma proteína a la comida y a la cena cansa, aunque el platillo cambie.
  for (const list of blocks.values()) score -= (list.length - new Set(list.map(({ main }) => main)).size) * 16;
  // Una lista del súper corta, donde cada producto se aprovecha en varias comidas.
  return score - products * 5 - cost * thrift - Math.max(0, cost - budget) * 4;
}

const choiceCost = ({ recipe, portion }: Choice, prices: PriceBook) => portionCost([...recipe.ingredients.map(({ food }, index) => ({ foodId: food, amount: portion.amounts[index] })), portion.side], prices);

/** Parte de la semana más rica y de la más barata, mejora cada una y se queda con la mejor. */
function planWeek(decisions: Decision[], budget: number, thrift: number, prices: PriceBook): void {
  const starts = [(choice: Choice) => choice.quality, (choice: Choice) => -choiceCost(choice, prices)].map((value) => {
    for (const decision of decisions) decision.picked = decision.choices.reduce((best, choice, index) => (value(choice) > value(decision.choices[best]) ? index : best), 0);
    return { score: improve(decisions, budget, thrift, prices), picks: decisions.map(({ picked }) => picked) };
  });
  const { picks } = starts.reduce((best, item) => (item.score > best.score ? item : best));
  decisions.forEach((decision, index) => { decision.picked = picks[index]; });
}

function improve(decisions: Decision[], budget: number, thrift: number, prices: PriceBook): number {
  const unit = unitPrices(prices);
  const own = decisions.map(({ choices, days }) => choices.map((choice) => { const needs = new Float64Array(FOOD_IDS.length); addNeeds(needs, choice, days); return needs; }));
  const total = needsOf(decisions);
  const trial = new Float64Array(FOOD_IDS.length);
  let best = weekScore(decisions, basketOf(total, unit), budget, thrift);
  for (let round = 0; round < 8; round += 1) {
    let improved = false;
    decisions.forEach((decision, position) => {
      const before = decision.picked;
      let keep = before;
      for (let index = 0; index < decision.choices.length; index += 1) {
        if (index === keep) continue;
        decision.picked = index;
        for (let food = 0; food < trial.length; food += 1) trial[food] = total[food] - own[position][before][food] + own[position][index][food];
        const score = weekScore(decisions, basketOf(trial, unit), budget, thrift);
        if (score > best + 1e-6) { best = score; keep = index; improved = true; }
      }
      decision.picked = keep;
      for (let food = 0; food < total.length; food += 1) total[food] += own[position][keep][food] - own[position][before][food];
    });
    if (!improved) break;
  }
  return best;
}

/** Otra buena opción para la misma comida: distinta, parecida en costo y que no repita el día. */
function alternativeFor(decision: Decision, dayRecipes: Set<string>, seen: Map<string, number>, tight: boolean, prices: PriceBook): Choice {
  const first = decision.choices[decision.picked];
  const price = (choice: Choice) => choiceCost(choice, prices);
  const base = price(first);
  const score = (choice: Choice) => choice.quality - (seen.get(choice.recipe.id) ?? 0) * 14 - (choice.main === first.main ? 12 : 0) - Math.max(0, price(choice) - base * 1.1) * (tight ? 3 : 0.4);
  const others = decision.choices.filter(({ recipe }) => recipe.id !== first.recipe.id);
  const fresh = others.filter(({ recipe }) => !dayRecipes.has(recipe.id));
  return (fresh.length ? fresh : others).reduce<Choice | null>((best, choice) => (!best || score(choice) > score(best) ? choice : best), null) ?? first;
}

const THRIFT: Record<UserProfile['foodBudget'], number> = { economy: 0.25, balanced: 0.06, flexible: 0.01 };

function blocksOf(profile: UserProfile): number[] {
  if (profile.mealPreparationPreference !== 'meal_prep') return [0, 1, 2, 3, 4, 5, 6];
  if (profile.mealPrepStructure === 'same_by_meal') return [0, 0, 0, 0, 0, 0, 0];
  const rotation = Math.max(1, Math.min(7, profile.mealPrepRotationDays ?? 3));
  return [0, 1, 2, 3, 4, 5, 6].map((day) => Math.floor(day / rotation));
}

function noteFor(profile: UserProfile): string {
  if (profile.mealPreparationPreference !== 'meal_prep') return FRESH_NOTE;
  return profile.mealPrepStructure === 'same_by_meal'
    ? 'Meal prep: cada tipo de comida se repite durante la semana. Cocina en dos tandas o congela la mitad para que todo llegue fresco.'
    : `Meal prep: el menú completo rota cada ${Math.max(1, Math.min(7, profile.mealPrepRotationDays ?? 3))} días para reducir tiempo de cocina.`;
}

export function generateWeeklyMealPlan(profile: UserProfile, target: NutritionTarget | null, now = new Date(), imageUrls: Record<string, string> = {}, prices: PriceBook = {}): WeeklyMealPlan {
  const start = startOfLocalWeek(now);
  const weekStart = localDateKey(start);
  const dateKeys = WEEKDAYS.map((_, index) => { const date = new Date(start); date.setDate(start.getDate() + index); return localDateKey(date); });
  const week = (plans: DailyMealPlan[]): WeeklyMealPlan => ({ id: `weekly-meal-plan-${weekStart}`, weekStart, version: MEAL_PLAN_VERSION, days: plans.map((plan, index) => ({ dateKey: dateKeys[index], label: WEEKDAYS[index], plan })) });
  const paused = (note: string) => week(dateKeys.map((dateKey) => ({ id: `meal-plan-${dateKey}`, dateKey, status: 'needs_professional_review', target: null, meals: [], note })));
  const goal = readyTarget(target);
  if (!goal) return paused(REVIEW_NOTE);

  const count = Math.max(2, Math.min(6, Math.round(profile.mealsPerDay)));
  const types = MEAL_TYPES[count];
  const shares = DISTRIBUTIONS[count];
  const targets = slotTargets(goal, shares);
  const blocks = blocksOf(profile);
  const fruit = fruitFor(profile);
  const choicesByShare = new Map<string, Choice[]>();
  const decisions: Decision[] = [];
  for (const block of new Set(blocks)) types.forEach((mealType, slot) => {
    const key = `${mealType}:${targets[slot].calories}`;
    const pool = choicesByShare.get(key) ?? candidatesFor(mealType, profile, mealType === 'snack' ? 3 : 5).map((recipe): Choice => ({ recipe, portion: fitPortion(recipe, targets[slot], fruit), quality: 0, main: mainOf(recipe) }));
    choicesByShare.set(key, pool);
    const seed = `${weekStart}:${profile.preferredName}:${block}:${slot}`;
    decisions.push({ block, slot, mealType, days: blocks.filter((value) => value === block).length, picked: 0, choices: pool.map((choice) => ({ ...choice, quality: rate(choice.recipe, choice.portion, profile, seed) })) });
  });
  if (decisions.some(({ choices }) => !choices.length)) return paused(NO_RECIPES_NOTE);

  const budget = Math.max(0, profile.weeklyFoodBudgetMxn ?? Infinity);
  const thrift = THRIFT[profile.foodBudget] ?? THRIFT.balanced;
  const build = (limit: number): WeeklyMealPlan => {
    planWeek(decisions, limit, thrift, prices);
    const tight = basketOf(needsOf(decisions), unitPrices(prices)).cost > budget * 0.8;
    const seen = new Map<string, number>();
    const plans = new Map<number, Array<Omit<DailyMealPlanSlot, 'id'>>>();
    for (const block of new Set(blocks)) {
      const own = decisions.filter((decision) => decision.block === block);
      const today = new Set(own.map(({ choices, picked }) => choices[picked].recipe.id));
      // Lo que una colación no alcanza a cubrir lo compensan las comidas grandes, y así el día cierra en su meta.
      const left = { ...goal };
      const order = [...own].sort((a, b) => shares[a.slot] - shares[b.slot]);
      const meals: Array<Omit<DailyMealPlanSlot, 'id'>> = [];
      order.forEach((decision, position) => {
        const pending = order.slice(position).reduce((sum, { slot }) => sum + shares[slot], 0);
        const aim = Object.fromEntries(MACRO_KEYS.map((key) => [key, Math.max(1, (left[key] * shares[decision.slot]) / pending)])) as unknown as DailyNutritionSummary;
        const second = alternativeFor(decision, today, seen, tight, prices);
        today.add(second.recipe.id);
        seen.set(second.recipe.id, (seen.get(second.recipe.id) ?? 0) + 1);
        const options = [decision.choices[decision.picked].recipe, second.recipe].map((recipe) => optionFromPortion(recipe, decision.mealType, fitPortion(recipe, aim, fruit), prices, imageUrls[recipe.id] ?? null)) as [MealPlanOption, MealPlanOption];
        for (const key of MACRO_KEYS) left[key] -= options[0][key];
        const label = decision.mealType === 'snack' && types.indexOf('snack') !== decision.slot ? (decision.slot > types.indexOf('dinner') ? 'Colación nocturna' : 'Colación tarde') : LABELS[decision.mealType];
        meals[decision.slot] = { label, mealType: decision.mealType, target: targets[decision.slot], options, selectedOptionIndex: 0 };
      });
      plans.set(block, meals);
    }
    const note = noteFor(profile);
    return week(dateKeys.map((dateKey, day) => ({
      id: `meal-plan-${dateKey}`, dateKey, status: 'ready', target: goal, note,
      meals: plans.get(blocks[day])!.map((slot, index) => ({ ...slot, id: `${dateKey}-${slot.mealType}-${index}` })),
    })));
  };
  // El ajuste fino de porciones mueve unos pesos: si se pasa, se intenta con un límite más bajo.
  let best: { plan: WeeklyMealPlan; cost: number } | null = null;
  for (const margin of [0.96, 0.88, 0.75]) {
    const plan = build(budget * margin);
    const cost = planWeeklyCost(plan, prices);
    if (!best || cost < best.cost) best = { plan, cost };
    if (best.cost <= budget) break;
  }
  return best!.plan;
}

export function generateDailyMealPlan(profile: UserProfile, target: NutritionTarget | null, now = new Date(), imageUrls: Record<string, string> = {}): DailyMealPlan {
  const dateKey = localDateKey(now);
  return generateWeeklyMealPlan(profile, target, now, imageUrls).days.find((day) => day.dateKey === dateKey)!.plan;
}

/** Recetas seguras para cambiar una comida, con la porción ya ajustada; primero las que mejor quedan. */
export function mealAlternatives(profile: UserProfile, plan: WeeklyMealPlan, slotId: string, prices: PriceBook = {}, imageUrls: Record<string, string> = {}, limit = 12): MealPlanOption[] {
  const day = plan.days.find(({ plan: { meals } }) => meals.some(({ id }) => id === slotId));
  const slot = day?.plan.meals.find(({ id }) => id === slotId);
  if (!day || !slot) return [];
  const today = new Set(day.plan.meals.flatMap((meal) => (meal.id === slotId ? meal.options.map(({ id }) => id) : [meal.options[meal.selectedOptionIndex ?? 0].id])));
  // Cubre lo que cubría la opción elegida, para que el día siga cuadrando.
  const current = slot.options[slot.selectedOptionIndex ?? 0];
  const aim = current.items ? { calories: current.calories, proteinG: current.proteinG, carbohydratesG: current.carbohydratesG, fatG: current.fatG } : slot.target;
  return candidatesFor(slot.mealType, profile, limit)
    .filter(({ id }) => !today.has(id))
    .map((recipe) => ({ recipe, portion: fitPortion(recipe, aim, fruitFor(profile)) }))
    .sort((a, b) => rate(b.recipe, b.portion, profile, slotId) - rate(a.recipe, a.portion, profile, slotId))
    .slice(0, limit)
    .map(({ recipe, portion }) => optionFromPortion(recipe, slot.mealType, portion, prices, imageUrls[recipe.id] ?? null));
}

/** Foto de la receta; para un platillo de VITACOACH, la del más parecido. */
export function closestRecipeId(option: Pick<MealPlanOption, 'id' | 'name' | 'ingredients' | 'mealType'>): string | null {
  if (RECIPES.some(({ id }) => id === option.id)) return option.id;
  const notes = [option.name, ...option.ingredients];
  const scored = RECIPES.map((recipe) => ({
    id: recipe.id,
    score: (mentions([option.name], recipe.name) ? 3 : 0) + (recipe.mealTypes.includes(option.mealType) ? 1 : 0)
      + recipe.ingredients.reduce((sum, { food, role }) => sum + (mentions(notes, FOODS[food].name) ? (role === 'P' ? 3 : 1) : 0), 0) / Math.sqrt(recipe.ingredients.length),
  })).sort((a, b) => b.score - a.score);
  return scored[0].score >= 3 ? scored[0].id : null;
}
