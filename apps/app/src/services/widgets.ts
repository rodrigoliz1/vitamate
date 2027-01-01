import { Capacitor, registerPlugin } from '@capacitor/core';
import { atTime, getLocalWeekKey, localDateKey, pendingMeals, routineFor, summarizeNutritionDay, t, trainingWeek, translate, uiLanguage, weeklyMealPlanForDate, type EngagementHistory, type Streak } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { mealImageUrls } from '../data/staticMedia';

/** Contrato con `Summary` en VitaWidgets.swift. */
export interface WidgetSummary {
  english: boolean;
  day: string;
  weekStart: string;
  nutrition: Record<'kcal' | 'kcalTarget' | 'protein' | 'proteinTarget' | 'carbs' | 'carbsTarget' | 'fat' | 'fatTarget', number> | null;
  meals: Array<{ at: number; label: string; name: string; detail: string; image: string | null }>;
  training: { done: number; total: number } & Partial<Record<'next' | 'nextDetail' | 'firstTitle' | 'firstDetail', string>> | null;
  streak: { days: number; active: string[] };
}

export const widgetBridge = registerPlugin<Record<'save' | 'lingo', (options: { summary: string }) => Promise<{ shared: boolean }>>>('WidgetBridge');
export const widgetsAvailable = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

/** Lo que falta comer de hoy al domingo, con la hora que eligió la persona. */
function upcomingMeals(snapshot: VitamateSnapshot, history: EngagementHistory, now: Date): WidgetSummary['meals'] {
  const plan = weeklyMealPlanForDate(snapshot.mealPlans, now);
  const routine = routineFor(snapshot.profile!);
  const today = localDateKey(now);
  return (plan?.days ?? []).filter(({ dateKey }) => dateKey >= today).flatMap((day) => {
    const date = new Date(`${day.dateKey}T12:00:00`);
    const times = [...(day.dateKey === today ? pendingMeals(history, routine, now) : routine.meals.filter(({ enabled }) => enabled))].sort((a, b) => a.time.localeCompare(b.time));
    // De atrás hacia adelante: si ya registró una colación, la que queda es la última.
    return [...day.plan.meals].reverse().flatMap((slot) => {
      const position = times.findLastIndex(({ type }) => type === slot.mealType);
      if (position < 0) return [];
      const [{ time }] = times.splice(position, 1);
      const option = slot.options[slot.selectedOptionIndex ?? 0];
      return [{ at: atTime(date, time).getTime(), label: translate(slot.label), name: translate(option.name), detail: t`${option.calories} kcal · ${option.proteinG} g de proteína`, image: mealImageUrls[option.id] ? option.id : null }];
    });
  }).sort((a, b) => a.at - b.at);
}

export function widgetSummary(snapshot: VitamateSnapshot, history: EngagementHistory, streak: Pick<Streak, 'current'>, active: Set<string>, allowance = 0, now = new Date()): WidgetSummary {
  const totals = summarizeNutritionDay(snapshot.meals, localDateKey(now));
  const target = snapshot.nutritionTarget;
  const days = snapshot.workoutPlan?.status === 'needs_professional_review' ? [] : snapshot.workoutPlan?.days ?? [];
  const week = trainingWeek(days, snapshot.workoutSessions, now);
  const detail = (day?: (typeof days)[number]) => day && t`${day.durationMinutes} min · ${day.exercises.length} ejercicios`;
  return {
    english: uiLanguage() === 'en', day: localDateKey(now), weekStart: getLocalWeekKey(now),
    nutrition: target?.status === 'calculated' && target.calories !== null ? {
      kcal: Math.round(totals.calories), kcalTarget: target.calories + allowance, protein: Math.round(totals.proteinG), proteinTarget: target.proteinG ?? 0,
      carbs: Math.round(totals.carbohydratesG), carbsTarget: target.carbohydratesG ?? 0, fat: Math.round(totals.fatG), fatTarget: target.fatG ?? 0,
    } : null,
    meals: upcomingMeals(snapshot, history, now),
    training: days.length ? {
      done: week.done.length, total: days.length, next: week.pending[0] && translate(week.pending[0].title), nextDetail: detail(week.pending[0]),
      firstTitle: translate(days[0].title), firstDetail: detail(days[0]),
    } : null,
    streak: { days: streak.current, active: [...active].sort().slice(-10) },
  };
}

let sent = '';
/** Sin resumen (sesión cerrada) los widgets quedan vacíos. Solo cruza a iOS si algo cambió. */
export async function publishWidgets(summary: WidgetSummary | null): Promise<void> {
  if (!widgetsAvailable) return;
  const next = summary ? JSON.stringify(summary) : '-';
  if (next === sent) return;
  sent = next;
  await widgetBridge.save({ summary: summary ? next : '' }).catch(() => { sent = ''; });
}
