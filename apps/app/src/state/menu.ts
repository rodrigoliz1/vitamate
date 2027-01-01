import { keepLocal } from '../services/keep';
import { generateWeeklyMealPlan, MEAL_PLAN_VERSION, planWeeklyCost, priceBookFrom, refreshWeeklyMealPlan, weeklyMealPlanForDate, weekWithDishes, type FavoriteDish, type GroceryEstimate, type MealEntry, type NutritionTarget, type PriceBook, type UserProfile, type WeeklyMealPlan } from '@vitamate/domain';

const PRICES_KEY = 'vitamate.price-book.v1';

/** Precios oficiales de la ciudad vistos en el último estimado: el menú se arma con ellos. */
export function storedPrices(): PriceBook {
  try {
    const book = JSON.parse(window.localStorage.getItem(PRICES_KEY) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(book).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0));
  } catch { return {}; }
}

export function rememberPrices(estimate: GroceryEstimate): void {
  const seen = priceBookFrom(estimate);
  if (Object.keys(seen).length) keepLocal(PRICES_KEY, JSON.stringify({ ...storedPrices(), ...seen }));
}
export const forgetPrices = () => window.localStorage.removeItem(PRICES_KEY);

/** Menú de la semana. Los días que ya pasaron y lo que ya se registró hoy no cambian. */
export function buildMenu(profile: UserProfile, target: NutritionTarget | null, plans: WeeklyMealPlan[] = [], meals: MealEntry[] = [], now = new Date(), dishes: FavoriteDish[] = []): WeeklyMealPlan {
  const logged = new Set(meals.flatMap(({ planSlotId }) => planSlotId ?? []));
  const fresh = generateWeeklyMealPlan(profile, target, now, {}, storedPrices());
  return weekWithDishes(refreshWeeklyMealPlan(weeklyMealPlanForDate(plans, now), fresh, now, logged), fresh, dishes, profile, target, now, logged, storedPrices());
}

/** La semana en curso con otra lista de favoritos: los días que no cambian se quedan como están. */
export function menuWithDishes(profile: UserProfile, target: NutritionTarget | null, plans: WeeklyMealPlan[], meals: MealEntry[], dishes: FavoriteDish[], now = new Date()): WeeklyMealPlan | null {
  const plan = weeklyMealPlanForDate(plans, now);
  if (!plan) return null;
  return weekWithDishes(plan, generateWeeklyMealPlan(profile, target, now, {}, storedPrices()), dishes, profile, target, now, new Set(meals.flatMap(({ planSlotId }) => planSlotId ?? [])), storedPrices());
}

/** Falta el menú de esta semana o lo armó una versión anterior de la app. */
export const needsMenu = (plans: WeeklyMealPlan[], now = new Date()): boolean => weeklyMealPlanForDate(plans, now)?.version !== MEAL_PLAN_VERSION;
/** Solo se usa la semana en curso; guardar más solo haría pesada la copia en la nube. */
export const KEPT_MENUS = 3;
export const withMenu = (plans: WeeklyMealPlan[], menu: WeeklyMealPlan): WeeklyMealPlan[] => [...plans.filter(({ weekStart }) => weekStart !== menu.weekStart), menu].slice(-KEPT_MENUS);

/** Cuánto costaría y qué cambiaría con otro presupuesto, sin guardar nada. */
export function previewBudget(profile: UserProfile, target: NutritionTarget | null, plans: WeeklyMealPlan[], meals: MealEntry[], dishes: FavoriteDish[], weeklyFoodBudgetMxn: number): { cost: number; changes: number } {
  const current = weeklyMealPlanForDate(plans);
  const next = buildMenu({ ...profile, weeklyFoodBudgetMxn }, target, plans, meals, new Date(), dishes);
  const names = (plan: WeeklyMealPlan | null) => plan?.days.flatMap((day) => day.plan.meals.map((slot) => slot.options[slot.selectedOptionIndex ?? 0].id)) ?? [];
  const before = names(current);
  return { cost: planWeeklyCost(next, storedPrices()), changes: names(next).filter((id, index) => id !== before[index]).length };
}
