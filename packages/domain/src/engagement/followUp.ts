import { t } from '../i18n.js';
import { isTrainingSession, localDateKey, summarizeNutritionDay, type EngagementHistory } from '../index.js';
import { activeDayKeys, computeStreak } from './progress.js';
import { addDays, atTime, startOfDay, type RoutineSchedule } from './routine.js';

export type FollowUpReason = 'away' | 'training' | 'meals' | 'protein' | 'energy';

export interface FollowUp {
  reason: FollowUpReason;
  title: string;
  body: string;
  action: string;
  path: string;
}

/**
 * Detecta que algo se está cayendo y propone un solo paso. Habla de lo que sigue,
 * nunca de culpa, y no comenta calorías a quien marcó una situación de salud.
 */
export function assessFollowUp(history: EngagementHistory, routine: RoutineSchedule, now = new Date()): FollowUp | null {
  const { profile, nutritionTarget: target } = history;
  const today = startOfDay(now);
  const since = startOfDay(new Date(profile.completedAt)).getTime();
  const daysUsing = Math.round((today.getTime() - since) / 86_400_000);
  if (daysUsing < 3) return null;

  const active = activeDayKeys(history, now);
  const streak = computeStreak(active, now);
  if (!streak.activeToday) {
    const last = streak.lastActiveKey;
    const quietDays = last ? Math.round((today.getTime() - startOfDay(new Date(`${last}T12:00:00`)).getTime()) / 86_400_000) : daysUsing;
    if (quietDays >= 3) return { reason: 'away', title: 'Qué bueno que volviste', body: t`Pasaron ${quietDays} días y tu avance sigue aquí. Registra tu próxima comida y con eso arrancas de nuevo.`, action: 'Registrar comida', path: '/nutricion' };
  }

  const week = Array.from({ length: 7 }, (_, index) => addDays(today, -(index + 1))).filter((day) => day.getTime() >= since);
  const weekStart = week.length ? week[week.length - 1].getTime() : today.getTime();
  const planned = week.filter((day) => routine.trainingDays.includes(day.getDay())).length;
  const done = history.workoutSessions.filter((session) => isTrainingSession(session) && Date.parse(session.completedAt) >= weekStart).length;
  // Quien entrenó hoy o ayer ya retomó: recordarle lo que faltó solo desanima.
  const resumed = history.workoutSessions.some((session) => isTrainingSession(session) && Date.parse(session.completedAt) >= addDays(today, -1).getTime());
  if (!resumed && planned - done >= 2) return { reason: 'training', title: 'Tu semana todavía se arregla', body: t`Quedaron ${planned - done} entrenamientos pendientes en los últimos siete días. No los repongas todos: haz el siguiente y listo.`, action: 'Ver entrenamiento', path: '/entrenar' };

  const mealDays = new Set(history.meals.map((meal) => localDateKey(new Date(meal.occurredAt))));
  const emptyDays = week.slice(0, 3).filter((day) => !mealDays.has(localDateKey(day))).length;
  if (week.length >= 3 && emptyDays >= 2 && !mealDays.has(localDateKey(now))) return { reason: 'meals', title: 'Llevamos días sin ver tus comidas', body: 'Con una al día ya podemos orientarte. Empieza por la última que recuerdes.', action: 'Registrar comida', path: '/nutricion' };

  if (target?.status !== 'calculated' || profile.safetyFlags.length || !target.calories || !target.proteinG) return null;
  // Solo días con registro suficiente: con una comida suelta el promedio engaña.
  const logged = week.map((day) => localDateKey(day)).filter((key) => history.meals.filter((meal) => localDateKey(new Date(meal.occurredAt)) === key).length >= 2).map((key) => summarizeNutritionDay(history.meals, key));
  if (logged.length < 3) return null;
  const average = (read: (day: (typeof logged)[number]) => number) => logged.reduce((sum, day) => sum + read(day), 0) / logged.length;
  const protein = average((day) => day.proteinG);
  if (protein < target.proteinG * 0.6) return { reason: 'protein', title: 'Tu proteína se está quedando corta', body: t`Promedias ${Math.round(protein)} g y tu meta es ${target.proteinG} g. Agrega una porción en tu próxima comida.`, action: 'Ver mi plan', path: '/nutricion' };
  if (average((day) => day.calories) > target.calories * 1.25) return { reason: 'energy', title: 'Vas por arriba de tu plan', body: 'Pasa. No hace falta compensar ni saltarte comidas: vuelve a tu plan en la siguiente.', action: 'Ver mi plan', path: '/nutricion' };
  return null;
}

/** Entrenamiento programado para ese día que aún no se ha hecho. */
export function trainingPending(history: EngagementHistory, routine: RoutineSchedule, day: Date): boolean {
  if (!routine.trainingDays.includes(day.getDay())) return false;
  const key = localDateKey(day);
  return !history.workoutSessions.some((session) => isTrainingSession(session) && localDateKey(new Date(session.completedAt)) === key);
}

/** Próxima comida del horario que aún no tiene registro hoy. */
export function nextMeal(history: EngagementHistory, routine: RoutineSchedule, now = new Date()) {
  const pending = pendingMeals(history, routine, now);
  return pending.find((meal) => atTime(now, meal.time).getTime() >= now.getTime() - 90 * 60_000) ?? null;
}

/** Comidas de hoy sin registro. Dos colaciones necesitan dos registros. */
export function pendingMeals(history: EngagementHistory, routine: RoutineSchedule, now = new Date()) {
  const counts = new Map<string, number>();
  const today = localDateKey(now);
  history.meals.filter((meal) => localDateKey(new Date(meal.occurredAt)) === today).forEach((meal) => counts.set(meal.mealType, (counts.get(meal.mealType) ?? 0) + 1));
  return routine.meals.filter((meal) => meal.enabled).sort((a, b) => a.time.localeCompare(b.time)).filter((meal) => {
    const count = counts.get(meal.type) ?? 0;
    if (count > 0) { counts.set(meal.type, count - 1); return false; }
    return true;
  });
}
