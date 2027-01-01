import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { localDateKey, MEAL_LABELS, pendingMeals, routineFor, translate, usualMeals, weeklyMealPlanForDate, type MealEntry, type MealType } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { widgetsAvailable, type WidgetSummary } from './widgets';

/** Lo que llega del reloj. `meal` es JSON con `WatchMeal`, de WatchData.swift. */
export interface WatchItem { kind: string; id: string; owner: string; meal: string }

interface WatchFood { id: string; name: string; kcal: number; protein: number; carbs: number; fat: number; grams?: number; source: MealEntry['source']; day?: string; type?: MealType; planSlotId?: string; planOptionId?: string }

/** Contrato con `WatchDay`, de WatchData.swift. */
export interface WatchDay {
  owner: string;
  english: boolean;
  day: string;
  nutrition: Record<'kcal' | 'kcalTarget' | 'protein' | 'proteinTarget', number> | null;
  slots: Array<{ type: MealType; label: string; time: string; done: boolean }>;
  plan: WatchFood[];
  usual: WatchFood[];
  order: Record<string, string[]>;
  logged: string[];
  training: { done: number; total: number; next?: string; nextDetail?: string } | null;
}

export const watchBridge = registerPlugin<{
  publish(options: { day: string }): Promise<void>;
  pending(): Promise<{ items: WatchItem[] }>;
  done(options: { keys: string[] }): Promise<void>;
  paired(): Promise<{ paired: boolean }>;
  addListener(event: 'watch', listener: () => void): Promise<PluginListenerHandle>;
}>('WatchBridge');
export const watchAvailable = widgetsAvailable;

const TYPES = Object.keys(MEAL_LABELS) as MealType[];

/** Lo justo para la muñeca: el día, lo que falta del plan y lo que se come seguido. */
export function watchDay(snapshot: VitamateSnapshot, summary: WidgetSummary, owner: string, premium: boolean, logged: string[], now = new Date()): WatchDay {
  const profile = snapshot.profile!;
  const routine = routineFor(profile);
  const pending = new Set(pendingMeals({ ...snapshot, profile }, routine, now));
  const taken = new Set(snapshot.meals.flatMap(({ planSlotId }) => planSlotId ?? []));
  const usual = new Map<string, WatchFood>();
  const order = Object.fromEntries(TYPES.map((type) => [type, usualMeals(snapshot.meals, type, now, 5).map((meal) => {
    usual.set(meal.id, { id: meal.id, name: meal.name, kcal: meal.calories, protein: meal.proteinG, carbs: meal.carbohydratesG, fat: meal.fatG, grams: meal.quantityGrams, source: meal.source });
    return meal.id;
  })]));
  const week = premium ? weeklyMealPlanForDate(snapshot.mealPlans, now)?.days ?? [] : [];
  return {
    owner, english: summary.english, day: summary.day,
    nutrition: summary.nutrition && { kcal: summary.nutrition.kcal, kcalTarget: summary.nutrition.kcalTarget, protein: summary.nutrition.protein, proteinTarget: summary.nutrition.proteinTarget },
    slots: routine.meals.filter(({ enabled }) => enabled).map((meal) => ({ type: meal.type, label: translate(MEAL_LABELS[meal.type]), time: meal.time, done: !pending.has(meal) })),
    plan: week.filter(({ dateKey, plan }) => dateKey >= localDateKey(now) && plan.status === 'ready').flatMap(({ dateKey, plan }) => plan.meals.filter(({ id }) => !taken.has(id)).map((slot) => {
      const option = slot.options[slot.selectedOptionIndex ?? 0];
      return { id: slot.id, name: translate(option.name), kcal: option.calories, protein: option.proteinG, carbs: option.carbohydratesG, fat: option.fatG, source: 'manual' as const, day: dateKey, type: slot.mealType, planSlotId: slot.id, planOptionId: option.id };
    })),
    usual: [...usual.values()], order, logged,
    training: summary.training && { done: summary.training.done, total: summary.training.total, next: summary.training.next, nextDetail: summary.training.nextDetail },
  };
}

export type WatchMealEntry = Omit<MealEntry, 'createdAt' | 'confirmed'>;

/** La comida marcada en el reloj, como si se hubiera registrado aquí. Nula si no se entiende o si ese platillo del plan ya está registrado. */
export function mealFromWatch(item: WatchItem, snapshot: Pick<VitamateSnapshot, 'meals' | 'mealPlans'>): { entry: WatchMealEntry; choose?: { slotId: string; index: 0 | 1 } } | null {
  let sent: { type: MealType; at: string; portion: number; food: WatchFood };
  try { sent = JSON.parse(item.meal) as typeof sent; } catch { return null; }
  const { food, portion, type } = sent;
  const values = food ? [food.kcal, food.protein, food.carbs, food.fat] : [];
  if (!food?.name?.trim() || !TYPES.includes(type) || !(portion > 0 && portion <= 10) || Number.isNaN(Date.parse(sent.at)) || !values.every((value) => Number.isFinite(value) && value >= 0)) return null;
  if (food.planSlotId && snapshot.meals.some(({ planSlotId }) => planSlotId === food.planSlotId)) return null;
  const slot = food.planSlotId ? snapshot.mealPlans.flatMap(({ days }) => days).flatMap(({ plan }) => plan.meals).find(({ id }) => id === food.planSlotId) : undefined;
  const index = slot ? slot.options.findIndex(({ id }) => id === food.planOptionId) : -1;
  const times = (value: number) => Math.round(value * portion * 10) / 10;
  return {
    entry: {
      // El nombre del plan se guarda en español, como al registrarlo en el iPhone.
      id: item.id, name: index >= 0 ? slot!.options[index].name : food.name, mealType: type, occurredAt: new Date(sent.at).toISOString(),
      calories: Math.round(food.kcal * portion), proteinG: times(food.protein), carbohydratesG: times(food.carbs), fatG: times(food.fat), source: food.source ?? 'manual',
      ...(food.grams ? { quantityGrams: times(food.grams) } : {}), ...(food.planSlotId ? { planSlotId: food.planSlotId, planOptionId: food.planOptionId } : {}),
    },
    ...(index >= 0 ? { choose: { slotId: slot!.id, index: index as 0 | 1 } } : {}),
  };
}

let sent = '';
/** Sin día (sesión cerrada) el reloj queda vacío. */
export async function publishWatch(day: WatchDay | null): Promise<void> {
  if (!watchAvailable) return;
  const next = day ? JSON.stringify(day) : '-';
  if (next === sent) return;
  sent = next;
  await watchBridge.publish({ day: day ? next : '' }).catch(() => { sent = ''; });
}
