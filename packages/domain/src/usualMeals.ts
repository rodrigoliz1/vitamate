import type { MealEntry, MealType } from './index.js';

const DAY = 86_400_000;
const keyOf = (meal: MealEntry) => `${meal.name.trim().toLowerCase()}|${Math.round(meal.calories / 25)}`;

/** Lo que alguien come seguido, para registrarlo con un toque. Primero lo de esta hora del día; fuera queda lo que ya registró en esta comida. */
export function usualMeals(meals: MealEntry[], type: MealType, now = new Date(), limit = 6): MealEntry[] {
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const groups = new Map<string, { last: MealEntry; count: number; here: number; today: boolean }>();
  for (const meal of meals) {
    const at = Date.parse(meal.occurredAt);
    if (!(at > now.getTime() - 45 * DAY && at <= now.getTime() + DAY) || meal.planSlotId || !meal.name.trim()) continue;
    const known = groups.get(keyOf(meal)) ?? { last: meal, count: 0, here: 0, today: false };
    if (Date.parse(known.last.occurredAt) < at) known.last = meal;
    known.count += 1; if (meal.mealType === type) { known.here += 1; if (at >= midnight.getTime()) known.today = true; }
    groups.set(keyOf(meal), known);
  }
  const fresh = midnight.getTime() - DAY;
  return [...groups.values()].filter(({ count, last, today }) => !today && (count > 1 || Date.parse(last.occurredAt) >= fresh))
    .sort((a, b) => Number(b.here > 0) - Number(a.here > 0) || b.count + b.here - a.count - a.here || Date.parse(b.last.occurredAt) - Date.parse(a.last.occurredAt)).slice(0, limit).map(({ last }) => last);
}
