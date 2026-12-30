import type { DailyNutritionSummary, MealPlanOption, MealType, PlannedIngredient } from '../index.js';
import { translate, uiLanguage } from '../i18n.js';
import { formatFood, formatVolume, type MeasurementUnits } from '../units.js';
import { FOODS, foodById, type Food, type FoodId } from './foods.js';
import type { Recipe, RecipeIngredient } from './recipes.js';

type Macros = readonly [kcal: number, protein: number, carbs: number, fat: number];

export function macrosOf(food: Food, amount: number): Macros {
  const grams = (amount * (food.unit === 'pieza' ? food.gramsPerPiece : 1)) / 100;
  return [food.kcal * grams, food.protein * grams, food.carbs * grams, food.fat * grams];
}

const grid = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, index) => from + index * step);
const SCALES = { P: grid(0.5, 2.3, 0.1), C: grid(0.3, 2.6, 0.1), F: grid(0.4, 2.2, 0.2) };

function kitchenAmount({ food: id, amount, role }: RecipeIngredient, scale: number): number {
  const food: Food = FOODS[id];
  const wanted = role === 'X' ? amount : amount * scale;
  const step = food.unit === 'g' && wanted >= 100 ? Math.max(10, food.step) : food.step;
  return Math.min(food.max, Math.max(step, Math.round(wanted / step) * step));
}

/** Qué tan lejos queda una porción de lo que pide la comida; las calorías y la proteína pesan más. */
export function portionError([kcal, protein, carbs, fat]: Macros, target: DailyNutritionSummary): number {
  const share = (value: number, goal: number) => (value - goal) / Math.max(goal, 5);
  const missing = share(protein, target.proteinG);
  return Math.abs(share(kcal, target.calories)) * 3 + (missing < 0 ? -missing * 2 : missing * 0.6)
    + Math.abs(share(carbs, target.carbohydratesG)) * 0.5 + Math.abs(share(fat, target.fatG)) * 0.6;
}

export interface Portion { amounts: number[]; macros: Macros; error: number; side: PlannedIngredient | null }

export const SIDE_STEP = 'Acompaña con la fruta.';
/** Fruta que completa la energía cuando el plato, en una porción normal, se queda corto. */
const SIDES: Array<PlannedIngredient> = [{ foodId: 'banana', amount: 1 }, { foodId: 'apple', amount: 1 }, { foodId: 'papaya', amount: 250 }];

/** Cantidades de cocina (nada de 73 g ni 1.3 huevos) que más se acercan a la meta de la comida. */
export function fitPortion(recipe: Recipe, target: DailyNutritionSummary, allowed: (foodId: string) => boolean = () => true): Portion {
  const plain = fitPlate(recipe, target);
  if (target.calories < 400 || plain.error < 0.12) return plain;
  return SIDES.filter(({ foodId }) => allowed(foodId) && !recipe.ingredients.some(({ food }) => food === foodId)).reduce<Portion>((best, side) => {
    const extra = macrosOf(foodById(side.foodId)!, side.amount);
    const plate = fitPlate(recipe, { calories: target.calories - extra[0], proteinG: target.proteinG - extra[1], carbohydratesG: target.carbohydratesG - extra[2], fatG: target.fatG - extra[3] });
    const macros = plate.macros.map((value, index) => value + extra[index]) as unknown as Macros;
    const error = portionError(macros, target) + 0.05;
    return error < best.error ? { ...plate, macros, error, side } : best;
  }, plain);
}

function fitPlate(recipe: Recipe, target: DailyNutritionSummary): Portion {
  // Se suma lo que aporta cada grupo ya redondeado: así el resultado es el que de verdad se sirve.
  const group = (role: 'P' | 'C' | 'F' | 'X', scales: number[]) => {
    const items = recipe.ingredients.filter((item) => item.role === role);
    const seen = new Set<string>();
    return (items.length ? scales : [1]).flatMap((scale) => {
      const amounts = items.map((item) => kitchenAmount(item, scale));
      if (seen.has(amounts.join())) return [];
      seen.add(amounts.join());
      return [{ scale, macros: items.map((item, index) => macrosOf(FOODS[item.food], amounts[index])).reduce<number[]>((sum, macros) => sum.map((value, index) => value + macros[index]), [0, 0, 0, 0]) }];
    });
  };
  const [fixed] = group('X', [1]);
  const proteins = group('P', SCALES.P); const carbs = group('C', SCALES.C); const fats = group('F', SCALES.F);
  let best = { error: Infinity, P: 1, C: 1, F: 1, macros: [0, 0, 0, 0] as Macros };
  for (const p of proteins) for (const c of carbs) for (const f of fats) {
    const at = (index: number) => fixed.macros[index] + p.macros[index] + c.macros[index] + f.macros[index];
    const macros: Macros = [at(0), at(1), at(2), at(3)];
    const error = portionError(macros, target);
    if (error < best.error) best = { error, P: p.scale, C: c.scale, F: f.scale, macros };
  }
  return { side: null, error: best.error, macros: best.macros, amounts: recipe.ingredients.map((item) => kitchenAmount(item, item.role === 'X' ? 1 : best[item.role])) };
}

const QUARTERS = ['', '¼', '½', '¾'];
/** «≈ ¾ taza», solo cuando la medida casera cae cerca de un cuarto. */
function homeMeasure({ measure, unit }: Food, amount: number): string {
  if (!measure || (unit === 'ml' && measure.one === 'taza')) return '';
  const quarters = Math.round((amount / measure.size) * 4);
  if (!quarters || Math.abs((quarters / 4) * measure.size - amount) / amount > 0.12) return '';
  return ` (≈ ${Math.floor(quarters / 4) || ''}${QUARTERS[quarters % 4]} ${translate(quarters > 4 ? measure.many : measure.one)})`;
}

/** La línea de un ingrediente en el idioma y las unidades de la persona. */
export function ingredientLine(item: PlannedIngredient, units?: MeasurementUnits): string {
  const food = foodById(item.foodId);
  if (!food) return '';
  const of = uiLanguage() === 'en' ? ' ' : ' de ';
  if (food.unit === 'pieza') return `${Math.floor(item.amount) || ''}${item.amount % 1 ? '½' : ''} ${translate(item.amount > 1 ? food.plural ?? food.name : food.name)}`;
  const amount = food.unit === 'g' ? (units ? formatFood(item.amount, units.food) : `${item.amount} g`) : units ? formatVolume(item.amount, units.volume) : `${item.amount} ml`;
  return `${amount}${of}${translate(food.name)}${homeMeasure(food, item.amount)}`;
}

/** Costo de lo que se come, sin contar el sobrante del paquete. */
export function portionCost(items: ReadonlyArray<PlannedIngredient | null>, prices: PriceBook = {}): number {
  return items.reduce((sum, item) => {
    const food = item && foodById(item.foodId);
    return food ? sum + item.amount * food.buyFactor * unitPrice(item.foodId, prices) : sum;
  }, 0);
}

/** Precio por g, ml o pieza; los de PROFECO de la ciudad ganan a la referencia. */
export type PriceBook = Readonly<Record<string, number>>;
export function unitPrice(id: string, prices: PriceBook = {}): number {
  const food = foodById(id);
  if (!food) return 0;
  return prices[id] ?? food.price / (food.unit === 'pieza' ? 1 : 1000);
}

/** Lo que hay que gastar para tener `needed` (ya con cáscara y en crudo): paquetes completos, salvo la despensa. */
export function purchaseCost(id: string, needed: number, prices: PriceBook = {}): { packs: number; bought: number; cost: number } {
  const food = foodById(id)!;
  const packs = Math.max(1, Math.ceil(needed / food.pack - 1e-6));
  const bought = packs * food.pack;
  return { packs, bought, cost: (food.pantry ? needed : bought) * unitPrice(id, prices) };
}

export function optionFromPortion(recipe: Recipe, mealType: MealType, portion: Portion, prices: PriceBook = {}, imageUrl: string | null = null): MealPlanOption {
  const items = recipe.ingredients.map(({ food }, index): PlannedIngredient => ({ foodId: food as FoodId, amount: portion.amounts[index] }));
  if (portion.side) items.push(portion.side);
  const spanish = items.map((item) => {
    const food = foodById(item.foodId)!;
    if (food.unit === 'pieza') return `${item.amount} ${item.amount > 1 ? food.plural ?? food.name : food.name}`;
    return `${item.amount} ${food.unit} de ${food.name}`;
  });
  const [kcal, protein, carbs, fat] = portion.macros.map(Math.round);
  return {
    id: recipe.id, name: recipe.name, mealType, calories: kcal, proteinG: protein, carbohydratesG: carbs, fatG: fat,
    ingredients: recipe.seasonings ? [...spanish, recipe.seasonings] : spanish, items: recipe.seasonings ? [...items, null] : items,
    seasonings: recipe.seasonings, steps: portion.side ? [...recipe.steps, SIDE_STEP] : recipe.steps, prepMinutes: recipe.prepMinutes, difficulty: recipe.difficulty,
    keepsDays: recipe.keepsDays, costMxn: Math.round(portionCost(items, prices)), imageUrl,
  };
}
