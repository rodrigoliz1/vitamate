import type { GroceryEstimate, GroceryEstimateConfidence, GroceryEstimateRequest, GroceryIngredientEstimate, GroceryItem, WeeklyMealPlan } from '../index.js';
import { foodById, FOODS, shoppingName, type Food } from './foods.js';
import { purchaseCost, unitPrice, type PriceBook } from './portions.js';

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX').replace(/\s+/g, ' ').trim();
const money = (value: number) => Math.round(value * 100) / 100;

/** El alimento del catálogo detrás de un renglón de la lista, aunque venga de un plan anterior. */
export function foodForItem({ id, name, unit }: Pick<GroceryItem, 'id' | 'name' | 'unit'>): { id: string; food: Food } | null {
  const direct = foodById(id);
  if (direct) return direct.unit === unit ? { id, food: direct } : null;
  const wanted = plain(name);
  const found = (Object.entries(FOODS) as Array<[string, Food]>)
    .filter(([, food]) => food.unit === unit)
    .map(([key, food]) => ({ id: key, food, size: Math.max(...[food.name.replace(/ \(.*\)/, ''), food.plural, food.buyName].map((label) => (label && (` ${wanted} `.includes(` ${plain(label)} `) || (wanted.includes(' ') && ` ${plain(label)} `.includes(` ${wanted} `))) ? label.length : 0))) }))
    .filter(({ size }) => size > 0).sort((a, b) => b.size - a.size)[0];
  return found ? { id: found.id, food: found.food } : null;
}

/** Lista del súper de la semana (o de lo que falta, con `from`), ya en peso de compra. */
export function buildWeeklyGroceryList(plan: WeeklyMealPlan, choices: Record<string, 0 | 1> = {}, from = ''): { items: GroceryItem[]; seasonings: string[] } {
  const catalog = new Map<string, number>();
  const written = new Map<string, { name: string; quantity: number; unit: GroceryItem['unit'] }>();
  const seasonings = new Set<string>();
  const add = (nameValue: string, quantity: number, unit: GroceryItem['unit']) => {
    const name = nameValue.trim().replace(/^(de|del)\s+/i, '').replace(/ \([^)]*\)$/, '').replace(/ (en crudo|ya cocido)$/, '').replace(/\s+/g, ' ');
    // Lo escrito a mano (o por VITACOACH) se suma al mismo producto, no en otro renglón.
    const known = foodForItem({ id: '', name, unit });
    if (known) { catalog.set(known.id, (catalog.get(known.id) ?? 0) + quantity * known.food.buyFactor); return; }
    const key = `${name.toLocaleLowerCase('es-MX')}|${unit}`;
    written.set(key, { name, unit, quantity: (written.get(key)?.quantity ?? 0) + quantity });
  };
  for (const day of plan.days) if (day.dateKey >= from) for (const slot of day.plan.meals) {
    const option = slot.options[choices[slot.id] ?? slot.selectedOptionIndex ?? 0];
    // Lo que se compra hecho no va al súper.
    if (option.place) continue;
    option.ingredients.forEach((ingredient, index) => {
      // Si alguien cambió la receta sin actualizar esto, manda el texto.
      const item = option.items?.length === option.ingredients.length ? option.items[index] : null;
      const food = item && foodById(item.foodId);
      if (food) { catalog.set(item.foodId, (catalog.get(item.foodId) ?? 0) + item.amount * food.buyFactor); return; }
      if (option.seasonings && ingredient === option.seasonings) { seasonings.add(ingredient); return; }
      const match = ingredient.match(/^(\d+(?:\.\d+)?)\s*(g|ml)\s+(?:de\s+)?(.+)$/i);
      if (match) { add(match[3], Number(match[1]), match[2].toLowerCase() as 'g' | 'ml'); return; }
      const composite = ingredient.match(/^(\d+(?:\.\d+)?)\s+(.+?)\s+y\s+(\d+(?:\.\d+)?)\s*(g|ml)\s+(?:de\s+)?(.+)$/i);
      if (composite) { add(composite[2], Number(composite[1]), 'pieza'); add(composite[5], Number(composite[3]), composite[4].toLowerCase() as 'g' | 'ml'); return; }
      const pieces = ingredient.match(/^(\d+(?:\.\d+)?)\s+(?:porci[oó]n(?:es)?\s+de\s+|rebanadas?\s+de\s+)?(.+)$/i);
      if (pieces) { add(pieces[2], Number(pieces[1]), 'pieza'); return; }
      seasonings.add(ingredient);
    });
  }
  const items: GroceryItem[] = [
    ...[...catalog].map(([id, quantity]) => { const food = foodById(id)!; return { id, name: shoppingName(food), unit: food.unit, quantity: food.unit === 'pieza' ? Math.ceil(quantity - 1e-6) : Math.ceil(quantity / 5 - 1e-6) * 5 }; }),
    ...[...written].map(([id, item]) => ({ ...item, id, quantity: Math.round(item.quantity * 10) / 10 })),
  ];
  return { items: items.sort((a, b) => a.name.localeCompare(b.name, 'es-MX')), seasonings: [...seasonings] };
}

/** Costo semanal con precios de referencia (o los de PROFECO ya conocidos). Funciona sin conexión. */
export function planWeeklyCost(plan: WeeklyMealPlan, prices: PriceBook = {}): number {
  return Math.round(buildWeeklyGroceryList(plan).items.reduce((sum, item) => {
    const found = foodForItem(item);
    return found ? sum + purchaseCost(found.id, item.quantity, prices).cost : sum;
  }, 0));
}

const describePacks = (food: Food, packs: number, bought: number) => (food.unit === 'pieza' ? `${bought} ${bought === 1 ? 'pieza' : 'piezas'}` : food.pack <= 100 ? (bought >= 1000 ? `${bought / 1000} ${food.unit === 'g' ? 'kg' : 'L'}` : `${bought} ${food.unit}`) : `${packs} × ${food.pack} ${food.unit}`);

export function unavailableGroceryItem(item: GroceryItem, requiredQuantity: number, reasonUnavailable: string, canonicalName: string | null = null, category = 'Sin clasificar'): GroceryIngredientEstimate {
  return { ...item, canonicalName, category, requiredQuantity, purchaseQuantity: null, purchaseUnit: null, packageDescription: null, packagesToBuy: null, leftoverQuantity: null, consumedCostMxn: null, economicCostMxn: null, medianCostMxn: null, highCostMxn: null, sampleSize: 0, latestObservedAt: null, geographicScope: null, source: null, usedInpc: false, confidence: 'unavailable', reasonUnavailable };
}

/** Renglón con el precio de referencia de VITAMATE, para lo que PROFECO no tiene. */
export function referenceGroceryItem(item: GroceryItem, scale = 1): GroceryIngredientEstimate | null {
  const found = foodForItem(item);
  if (!found) return null;
  const { id, food } = found;
  const requiredQuantity = Math.round(item.quantity * scale * 10) / 10;
  const { packs, bought } = purchaseCost(id, requiredQuantity);
  const cost = bought * unitPrice(id);
  return {
    ...item, canonicalName: shoppingName(food), category: food.category, requiredQuantity, purchaseQuantity: bought, purchaseUnit: food.unit,
    packageDescription: describePacks(food, packs, bought), packagesToBuy: packs, leftoverQuantity: money(Math.max(0, bought - requiredQuantity)),
    consumedCostMxn: money(requiredQuantity * unitPrice(id)), economicCostMxn: money(cost * 0.85), medianCostMxn: money(cost), highCostMxn: money(cost * 1.25),
    sampleSize: 0, latestObservedAt: null, geographicScope: null, source: 'Referencia VITAMATE', usedInpc: false, confidence: 'low', pantry: food.pantry,
  };
}

/** Totales de la lista; de la despensa (aceite, avena, miel) solo cuenta lo que se usa esta semana. */
export function summarizeGrocery(items: GroceryIngredientEstimate[]) {
  const priced = items.filter((item) => item.medianCostMxn !== null);
  const total = (value: (item: GroceryIngredientEstimate) => number | null) => (priced.length ? money(priced.reduce((sum, item) => sum + (value(item) ?? 0), 0)) : null);
  const used = (item: GroceryIngredientEstimate, key: 'economicCostMxn' | 'medianCostMxn' | 'highCostMxn') => (item.pantry && item.medianCostMxn ? ((item.consumedCostMxn ?? 0) * (item[key] ?? 0)) / item.medianCostMxn : item[key]);
  const categories = new Map<string, number>();
  for (const item of priced) categories.set(item.category, (categories.get(item.category) ?? 0) + (used(item, 'medianCostMxn') ?? 0));
  const confidence: GroceryEstimateConfidence = !priced.length ? 'unavailable' : items.some((item) => ['low', 'unavailable'].includes(item.confidence)) ? 'low' : items.some((item) => item.confidence === 'medium') ? 'medium' : 'high';
  return {
    economicTotalMxn: total((item) => used(item, 'economicCostMxn')), medianTotalMxn: total((item) => used(item, 'medianCostMxn')), highTotalMxn: total((item) => used(item, 'highCostMxn')),
    weekTotalMxn: total((item) => used(item, 'medianCostMxn')), consumedTotalMxn: total((item) => item.consumedCostMxn),
    pricedItems: priced.length, unpricedItems: items.length - priced.length, confidence,
    categories: [...categories].map(([category, cost]) => ({ category, medianCostMxn: money(cost) })).sort((a, b) => b.medianCostMxn - a.medianCostMxn),
    latestObservedAt: priced.flatMap((item) => item.latestObservedAt ?? []).sort().at(-1) ?? null,
  };
}

export const GROCERY_WARNING = 'Los precios son aproximados y pueden variar según la tienda, marca, presentación, disponibilidad, ciudad y fecha de compra.';
export const GROCERY_METHOD = 'Primero usa precios observados por PROFECO para tu ciudad, tu estado o el país. Lo que PROFECO no tiene se calcula con un precio de referencia de VITAMATE para México y se marca con confianza baja. Se cuentan paquetes completos; de la despensa que dura varias semanas solo se suma lo que usas.';

/** Estimado completo en el teléfono, para cuando no hay conexión con los precios oficiales. */
export function referenceGroceryEstimate(request: GroceryEstimateRequest, now = new Date()): GroceryEstimate {
  const scale = request.people * (request.periodDays / 7);
  const items = request.items.map((item) => referenceGroceryItem(item, scale) ?? unavailableGroceryItem(item, Math.round(item.quantity * scale * 10) / 10, 'Todavía no hay un precio de referencia para este ingrediente.'));
  return { city: request.city, state: request.state, periodDays: request.periodDays, people: request.people, ...summarizeGrocery(items), items, calculatedAt: now.toISOString(), cached: false, methodology: GROCERY_METHOD, warning: GROCERY_WARNING };
}

/** Precios oficiales confiables de un estimado, para que el menú se arme con ellos. */
export function priceBookFrom(estimate: GroceryEstimate): PriceBook {
  return Object.fromEntries(estimate.items.flatMap((item) => {
    const found = foodForItem(item);
    if (!found || item.source !== 'PROFECO QQP' || !item.medianCostMxn || !item.purchaseQuantity) return [];
    return [[found.id, item.medianCostMxn / item.purchaseQuantity]];
  }));
}
