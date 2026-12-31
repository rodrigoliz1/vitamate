import type { EngagementHistory } from './engagement/progress.js';
import { addDays, startOfDay } from './engagement/routine.js';
import { foodDayDone } from './calendar.js';
import { localDateKey, startOfLocalWeek, summarizeNutritionDay, type NutritionTarget, type UserProfile } from './index.js';

/**
 * Un día que ya pasó sin una sola comida anotada se da por cumplido: lo más probable es que
 * se haya olvidado registrar, no que no se comiera. Es una suposición: cuenta para el balance
 * de la semana, pero no da racha, trofeos ni VITACOINS, y se borra en cuanto hay un registro real.
 */
export type FoodDay = 'complete' | 'partial' | 'assumed' | 'open';
type FoodHistory = Pick<EngagementHistory, 'profile' | 'nutritionTarget' | 'meals'>;

/** Antes de que empezara a usar VITAMATE no hay nada que suponer. */
const firstFullDay = (profile: Pick<UserProfile, 'completedAt'>) => addDays(startOfDay(new Date(profile.completedAt)), 1);

export function foodDay({ profile, nutritionTarget: target, meals }: FoodHistory, key: string, now = new Date()): FoodDay {
  const mine = meals.filter(({ occurredAt }) => localDateKey(new Date(occurredAt)) === key);
  if (!mine.length) return key < localDateKey(now) && key >= localDateKey(firstFullDay(profile)) ? 'assumed' : 'open';
  if (foodDayDone(mine, key, target, profile.mealsPerDay)) return 'complete';
  // Pasarse no es un registro incompleto: sólo se pregunta cuando faltó.
  if (target?.status === 'calculated' && target.calories && summarizeNutritionDay(mine, key).calories >= target.calories * .85) return 'complete';
  return 'partial';
}

/** Días de esta semana, anteriores a hoy, que se dan por cumplidos. */
export function assumedDays(history: FoodHistory, now = new Date()): string[] {
  const monday = startOfLocalWeek(now);
  const count = (now.getDay() + 6) % 7;
  return Array.from({ length: count }, (_, index) => localDateKey(addDays(monday, index))).filter((key) => foodDay(history, key, now) === 'assumed');
}

export interface MealQuestion { day: string; kind: 'empty' | 'partial'; meals: number; calories: number | null; target: number | null }
/** Por cuántos días atrás se pregunta: más allá, nadie se acuerda bien. */
export const MEAL_QUESTION_DAYS = 2;
/** El día reciente más cercano que falta registrar o completar. `answered` son los que ya se contestaron. */
export function mealQuestion(history: FoodHistory, answered: readonly string[] = [], now = new Date()): MealQuestion | null {
  for (let back = 1; back <= MEAL_QUESTION_DAYS; back += 1) {
    const day = localDateKey(addDays(startOfDay(now), -back));
    if (answered.includes(day)) continue;
    const state = foodDay(history, day, now);
    if (state !== 'assumed' && state !== 'partial') continue;
    // A quien cuida su relación con la comida, o tiene una condición de salud, no se le habla de calorías.
    const numbers = history.nutritionTarget?.status === 'calculated' && !history.profile.safetyFlags.length ? history.nutritionTarget.calories : null;
    const meals = history.meals.filter(({ occurredAt }) => localDateKey(new Date(occurredAt)) === day);
    return { day, kind: state === 'assumed' ? 'empty' : 'partial', meals: meals.length, calories: numbers === null ? null : Math.round(summarizeNutritionDay(meals, day).calories), target: numbers };
  }
  return null;
}

type Totals = { calories: number; proteinG: number; carbohydratesG: number; fatG: number };
/** Lo registrado en la semana más lo que se da por cumplido. */
export function withAssumed(consumed: Totals, target: NutritionTarget, days: number): Totals {
  return { calories: consumed.calories + target.calories! * days, proteinG: consumed.proteinG + target.proteinG! * days, carbohydratesG: consumed.carbohydratesG + target.carbohydratesG! * days, fatG: consumed.fatG + target.fatG! * days };
}
