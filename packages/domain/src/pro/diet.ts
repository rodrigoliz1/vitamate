import { allergensFrom, foodById, mentions, type Allergen } from '../meals/foods.js';
import type { FoodCatalogItem, MealType } from '../index.js';
import { amount, id, list, text } from './clean.js';
import { DIET_UNITS, type DietDay, type DietItem, type DietMeal, type DietOption, type DietPlan, type DietTarget, type Per100 } from './types.js';

const MEALS: readonly MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const SOURCES = ['vitamate', 'open_food_facts', 'usda', 'professional'] as const;
export const DIET_DAYS = 28;

function per100(value: unknown): Per100 | null {
  const raw = value as Partial<Per100> | null;
  if (!raw || typeof raw !== 'object') return null;
  const [kcal, protein, carbs, fat] = [amount(raw.kcal, 0, 900), amount(raw.protein, 0, 100), amount(raw.carbs, 0, 100), amount(raw.fat, 0, 100)];
  return kcal === null || protein === null || carbs === null || fat === null ? null : { kcal, protein, carbs, fat };
}
function item(value: unknown): DietItem | null {
  const raw = value as Partial<DietItem>, name = text(raw?.name, 120), quantity = amount(raw?.quantity, 0, 5000);
  if (!name || quantity === null || quantity === 0 || !DIET_UNITS.includes(raw.unit!)) return null;
  const foodId = typeof raw.foodId === 'string' && foodById(raw.foodId) ? raw.foodId : undefined;
  return { id: id(raw.id), name, quantity, unit: raw.unit!, grams: raw.unit === 'g' ? quantity : amount(raw.grams, 0, 5000), state: raw.state === 'raw' || raw.state === 'cooked' ? raw.state : null, per100: per100(raw.per100), source: SOURCES.includes(raw.source!) ? raw.source! : 'professional', ...(foodId ? { foodId } : {}) };
}
function option(value: unknown): DietOption {
  const raw = value as Partial<DietOption>;
  return { id: id(raw?.id), name: text(raw?.name, 120), items: list(raw?.items, 40, item), steps: list(raw?.steps, 20, (step) => text(step, 600) || null), note: text(raw?.note, 600) };
}
function meal(value: unknown): DietMeal | null {
  const raw = value as Partial<DietMeal>, label = text(raw?.label, 60);
  if (!label) return null;
  const options = list(raw.options, 6, option);
  return { id: id(raw.id), label, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time ?? '') ? raw.time! : '', mealType: MEALS.includes(raw.mealType!) ? raw.mealType! : 'snack', options: options.length ? options : [option({})], note: text(raw.note, 600) };
}
/** Deja sólo lo que el plan admite. Igual en el portal, la app y el servidor: lo que no cabe se descarta aquí. */
export function cleanDiet(value: unknown): DietPlan | null {
  const raw = value as Partial<DietPlan> | null;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.days) || !raw.days.length || raw.days.length > DIET_DAYS) return null;
  const target = (raw.target ?? {}) as Partial<DietTarget>;
  return {
    days: raw.days.map((day) => ({ meals: list((day as DietDay)?.meals, 12, meal).sort((a, b) => (a.time || '99').localeCompare(b.time || '99')) })),
    target: { calories: amount(target.calories, 0, 10000), proteinG: amount(target.proteinG, 0, 600), carbohydratesG: amount(target.carbohydratesG, 0, 1500), fatG: amount(target.fatG, 0, 500), waterMl: amount(target.waterMl, 0, 10000) },
    notes: text(raw.notes, 4000),
  };
}
export const emptyDiet = (days = 7): DietPlan => ({ days: Array.from({ length: days }, () => ({ meals: [] })), target: { calories: null, proteinG: null, carbohydratesG: null, fatG: null, waterMl: null }, notes: '' });

export interface Totals { kcal: number; protein: number; carbs: number; fat: number; /** Alimentos sin peso o sin nutrientes: el total no los incluye. */ unknown: number }
export const addTotals = (all: readonly Totals[]): Totals => all.reduce((sum, one) => ({ kcal: sum.kcal + one.kcal, protein: sum.protein + one.protein, carbs: sum.carbs + one.carbs, fat: sum.fat + one.fat, unknown: sum.unknown + one.unknown }), { kcal: 0, protein: 0, carbs: 0, fat: 0, unknown: 0 });
/** Nutrientes = gramos ÷ 100 × valor por 100 g. Sin redondear hasta mostrarlos. */
export function itemTotals(one: DietItem): Totals {
  if (!one.per100 || one.grams === null) return { kcal: 0, protein: 0, carbs: 0, fat: 0, unknown: 1 };
  const share = one.grams / 100;
  return { kcal: one.per100.kcal * share, protein: one.per100.protein * share, carbs: one.per100.carbs * share, fat: one.per100.fat * share, unknown: 0 };
}
export const optionTotals = (one: DietOption): Totals => addTotals(one.items.map(itemTotals));
export const dietDayTotals = (day: DietDay): Totals => addTotals(day.meals.map((one) => optionTotals(one.options[0])));

/** Cambiar la cantidad conserva la proporción de gramos; cambiar de unidad obliga a decir cuánto pesa. */
export function resize(one: DietItem, quantity: number): DietItem {
  return { ...one, quantity, grams: one.unit === 'g' ? quantity : one.grams === null || !one.quantity ? one.grams : Math.round(one.grams / one.quantity * quantity * 10) / 10 };
}
/** Otro alimento con las mismas calorías. Es una cuenta, no una tabla de equivalentes oficial. */
export function sameEnergy(from: DietItem, to: DietItem): DietItem {
  const wanted = itemTotals(from).kcal;
  if (!wanted || !to.per100?.kcal) return to;
  const grams = Math.round(wanted / to.per100.kcal * 100);
  return { ...to, quantity: grams, unit: 'g', grams };
}
export function itemFromFood(food: FoodCatalogItem, newId: string): DietItem {
  const grams = food.defaultPortionGrams ?? 100;
  const values = [food.caloriesPer100g, food.proteinPer100g, food.carbohydratesPer100g, food.fatPer100g];
  return { id: newId, name: food.name, quantity: grams, unit: 'g', grams, state: null, source: food.source, per100: values.some((value) => value === null) ? null : { kcal: values[0]!, protein: values[1]!, carbs: values[2]!, fat: values[3]! } };
}

const copyMeal = (one: DietMeal, newId: () => string): DietMeal => ({ ...structuredClone(one), id: newId() });
export const copyDay = (plan: DietPlan, from: number, to: number, newId: () => string): DietPlan => ({ ...plan, days: plan.days.map((day, index) => index === to ? { meals: plan.days[from].meals.map((one) => copyMeal(one, newId)) } : day) });
export function moveMeal(plan: DietPlan, mealId: string, to: number, copy: boolean, newId: () => string): DietPlan {
  const one = plan.days.flatMap((day) => day.meals).find((candidate) => candidate.id === mealId);
  if (!one || !plan.days[to]) return plan;
  const sorted = (meals: DietMeal[]) => [...meals].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  return { ...plan, days: plan.days.map((day, index) => { const rest = copy ? day.meals : day.meals.filter((candidate) => candidate.id !== mealId); return { meals: index === to ? sorted([...rest, copy ? copyMeal(one, newId) : one]) : rest }; }) };
}
export const repeatWeek = (plan: DietPlan, newId: () => string): DietPlan => plan.days.length + 7 > DIET_DAYS ? plan : { ...plan, days: [...plan.days, ...plan.days.slice(-7).map((day) => ({ meals: day.meals.map((one) => copyMeal(one, newId)) }))] };

export interface DietWarning { level: 'stop' | 'check'; code: 'empty_day' | 'empty_meal' | 'allergy' | 'disliked' | 'low_energy' | 'off_target' | 'target_mismatch' | 'unknown' | 'odd_food' | 'health'; day: number | null; detail: string }
/**
 * Señala lo que conviene revisar. No corrige nada ni sustituye el criterio profesional.
 * `stop` pide confirmación expresa antes de publicar.
 */
export function dietWarnings(plan: DietPlan, person: { allergies?: readonly string[]; disliked?: readonly string[]; restingKcal?: number | null; flags?: readonly string[] } = {}): DietWarning[] {
  const found: DietWarning[] = [], avoid = allergensFrom(person.allergies ?? []), target = plan.target;
  plan.days.forEach((day, index) => {
    if (!day.meals.length) { found.push({ level: 'check', code: 'empty_day', day: index, detail: '' }); return; }
    for (const one of day.meals) {
      if (!one.options[0].items.length && !one.options[0].name) found.push({ level: 'check', code: 'empty_meal', day: index, detail: one.label });
      for (const choice of one.options) for (const food of choice.items) {
        const contains = new Set<Allergen>([...allergensFrom([food.name]), ...(food.foodId ? foodById(food.foodId)!.allergens : [])]);
        if ([...contains].some((allergen) => avoid.has(allergen)) || mentions(person.allergies ?? [], food.name)) found.push({ level: 'stop', code: 'allergy', day: index, detail: `${one.label}: ${food.name}` });
        else if (mentions(person.disliked ?? [], food.name)) found.push({ level: 'check', code: 'disliked', day: index, detail: `${one.label}: ${food.name}` });
        // 4, 4 y 9 kcal por gramo; con fibra y alcohol la cuenta no es exacta, así que sólo salta lo muy distinto.
        if (food.per100 && Math.abs(food.per100.protein * 4 + food.per100.carbs * 4 + food.per100.fat * 9 - food.per100.kcal) > Math.max(60, food.per100.kcal * 0.35)) found.push({ level: 'check', code: 'odd_food', day: index, detail: food.name });
      }
    }
    const totals = dietDayTotals(day);
    if (totals.unknown) found.push({ level: 'check', code: 'unknown', day: index, detail: String(totals.unknown) });
    else {
      const floor = Math.max(1200, Math.round((person.restingKcal ?? 0) * 0.9));
      if (totals.kcal < floor) found.push({ level: 'stop', code: 'low_energy', day: index, detail: `${Math.round(totals.kcal)} < ${floor}` });
      if (target.calories && Math.abs(totals.kcal - target.calories) > target.calories * 0.1) found.push({ level: 'check', code: 'off_target', day: index, detail: `${Math.round(totals.kcal)} / ${target.calories}` });
    }
  });
  if (target.calories && target.proteinG !== null && target.carbohydratesG !== null && target.fatG !== null) {
    const energy = target.proteinG * 4 + target.carbohydratesG * 4 + target.fatG * 9;
    if (Math.abs(energy - target.calories) > target.calories * 0.08) found.push({ level: 'check', code: 'target_mismatch', day: null, detail: `${Math.round(energy)} / ${target.calories}` });
  }
  if (person.flags?.length) found.push({ level: 'check', code: 'health', day: null, detail: String(person.flags.length) });
  return found.filter((one, index) => found.findIndex((other) => other.code === one.code && other.day === one.day && other.detail === one.detail) === index);
}
