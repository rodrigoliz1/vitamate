import type { Habit, HabitLog } from '../habits.js';
import type { Quit, QuitEvent } from '../quitting.js';
import { translate, uiLocale, weekdayLetter } from '../i18n.js';
import { isTrainingSession, getLocalWeekKey, localDateKey, summarizeNutritionDay, type MealEntry, type NutritionTarget, type SleepEntry, type UserProfile, type WeightEntry, type WorkoutSession } from '../index.js';
import { addDays, startOfDay } from './routine.js';

export interface EngagementHistory {
  profile: UserProfile;
  nutritionTarget: NutritionTarget | null;
  meals: MealEntry[];
  workoutSessions: WorkoutSession[];
  weightEntries: WeightEntry[];
  sleepEntries: SleepEntry[];
  habits?: Habit[]; habitLogs?: HabitLog[]; quits?: Quit[]; quitEvents?: QuitEvent[];
  /** Avisar del momento del día, y el último día en que ya se compartió. */
  preferences?: { momentNotices?: boolean; momentDay?: string; mealDays?: string[] };
}

export type DayState = 'active' | 'protected' | 'missed' | 'pending' | 'future';

export interface Streak {
  current: number;
  best: number;
  /** Comodines: se gana uno por cada 7 días y cubre un día sin registros. */
  shields: number;
  activeToday: boolean;
  /** Veces que la persona volvió tras cinco días o más sin registrar. */
  comebacks: number;
  lastActiveKey: string | null;
  protectedKeys: string[];
}

export interface TrophySeries {
  id: string;
  name: string;
  hint: string;
  value: number;
  tiers: number[];
  /** Unidad para el texto del progreso. */
  unit: string;
}

export interface Trophy { id: string; seriesId: string; name: string; description: string; threshold: number; tier: number; tierCount: number }

export interface Level { number: number; name: string; points: number; levelStart: number; nextLevel: number }

const MAX_SHIELDS = 2;
const COMEBACK_GAP_DAYS = 5;
const LEVEL_NAMES = ['Arranque', 'En ritmo', 'Constante', 'Firme', 'Imparable', 'Referente', 'Leyenda'];

/** Días con algo registrado a mano; lo importado de Salud no cuenta como constancia. */
export function activeDayKeys(history: EngagementHistory, now = new Date()): Set<string> {
  const keys = new Set<string>();
  const limit = now.getTime();
  const add = (value: string) => {
    const date = new Date(value);
    if (Number.isFinite(date.getTime()) && date.getTime() <= limit) keys.add(localDateKey(date));
  };
  history.meals.forEach((meal) => add(meal.occurredAt));
  history.workoutSessions.forEach((session) => add(session.completedAt));
  history.weightEntries.forEach((entry) => add(entry.recordedAt));
  history.sleepEntries.filter((entry) => entry.source !== 'apple_health').forEach((entry) => add(entry.endedAt));
  history.habitLogs?.forEach(({ size, day }) => { if (size !== 'rest' && day <= localDateKey(now)) keys.add(day); });
  history.quitEvents?.forEach(({ at }) => add(at));
  return keys;
}

const dateFromKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
};

export function computeStreak(active: Set<string>, now = new Date()): Streak {
  const today = localDateKey(now);
  const result: Streak = { current: 0, best: 0, shields: 0, activeToday: active.has(today), comebacks: 0, lastActiveKey: null, protectedKeys: [] };
  const sorted = [...active].sort();
  if (!sorted.length) return result;
  let gap = 0;
  for (let day = dateFromKey(sorted[0]); localDateKey(day) <= today; day = addDays(day, 1)) {
    const key = localDateKey(day);
    if (active.has(key)) {
      if (gap >= COMEBACK_GAP_DAYS) result.comebacks += 1;
      gap = 0;
      result.current += 1;
      result.lastActiveKey = key;
      result.best = Math.max(result.best, result.current);
      if (result.current % 7 === 0) result.shields = Math.min(MAX_SHIELDS, result.shields + 1);
    } else if (key !== today) {
      gap += 1;
      if (result.current > 0 && result.shields > 0) {
        result.shields -= 1;
        result.protectedKeys.push(key);
      } else {
        result.current = 0;
      }
    }
  }
  return result;
}

/** Lunes a domingo de la semana actual. */
export function weekDays(active: Set<string>, streak: Streak, now = new Date()): Array<{ key: string; label: string; state: DayState; today: boolean }> {
  const today = localDateKey(now);
  const monday = addDays(startOfDay(now), -((now.getDay() + 6) % 7));
  return [1, 2, 3, 4, 5, 6, 0].map((day, index) => {
    const key = localDateKey(addDays(monday, index));
    const state: DayState = active.has(key) ? 'active' : key > today ? 'future' : key === today ? 'pending' : streak.protectedKeys.includes(key) ? 'protected' : 'missed';
    return { key, label: weekdayLetter(day), state, today: key === today };
  });
}

export function completeWeeks(sessions: WorkoutSession[], targetSessions: number): number {
  const counts = new Map<string, number>();
  sessions.forEach((session) => {
    const key = getLocalWeekKey(new Date(session.completedAt));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts.values()].filter((count) => count >= Math.max(1, targetSessions)).length;
}

export function totalVolumeKg(sessions: WorkoutSession[]): number {
  return Math.round(sessions.reduce((total, session) => total + (session.exerciseResults ?? []).reduce((sum, result) => sum + (result.sets ?? []).reduce((sets, set) => sets + set.completedReps * (set.loadKg ?? 0), 0), 0), 0));
}

/** Mejora sobre la mayor carga previa del mismo ejercicio; la primera vez solo fija la referencia. */
export function personalRecords(sessions: WorkoutSession[]): Array<{ sessionId: string; exerciseSlug: string; exerciseName: string; loadKg: number }> {
  const best = new Map<string, number>();
  const records: Array<{ sessionId: string; exerciseSlug: string; exerciseName: string; loadKg: number }> = [];
  for (const session of [...sessions].sort((a, b) => a.completedAt.localeCompare(b.completedAt))) {
    for (const result of session.exerciseResults ?? []) {
      const load = Math.max(0, ...(result.sets ?? []).filter((set) => set.completedReps > 0).map((set) => set.loadKg ?? 0));
      if (!load) continue;
      const previous = best.get(result.exerciseSlug);
      if (previous !== undefined && load > previous) records.push({ sessionId: session.id, exerciseSlug: result.exerciseSlug, exerciseName: result.exerciseName, loadKg: load });
      best.set(result.exerciseSlug, Math.max(previous ?? 0, load));
    }
  }
  return records;
}

function mealsByDay(meals: MealEntry[]): Map<string, MealEntry[]> {
  const days = new Map<string, MealEntry[]>();
  meals.forEach((meal) => {
    const key = localDateKey(new Date(meal.occurredAt));
    days.set(key, [...(days.get(key) ?? []), meal]);
  });
  return days;
}

export function trophySeries(history: EngagementHistory, streak: Streak): TrophySeries[] {
  const { profile, nutritionTarget: target } = history;
  const trained = history.workoutSessions.filter(isTrainingSession);
  const proteinTarget = target?.status === 'calculated' && !profile.safetyFlags.length ? target.proteinG : null;
  const proteinDays = proteinTarget ? [...mealsByDay(history.meals)].filter(([key, meals]) => summarizeNutritionDay(meals, key).proteinG >= proteinTarget * 0.9).length : 0;
  return [
    { id: 'streak', name: 'Constancia', hint: 'Días seguidos registrando algo', value: streak.best, tiers: [3, 7, 14, 30, 60, 100, 365], unit: 'días' },
    { id: 'workouts', name: 'Entrenamientos', hint: 'Sesiones terminadas', value: trained.length, tiers: [1, 5, 15, 30, 60, 100, 200], unit: 'sesiones' },
    { id: 'weeks', name: 'Semana completa', hint: 'Semanas en que cumpliste todas tus sesiones', value: completeWeeks(trained, profile.weeklyTrainingDays), tiers: [1, 4, 8, 16, 26, 52], unit: 'semanas' },
    { id: 'meals', name: 'Bitácora', hint: 'Comidas registradas', value: history.meals.length, tiers: [1, 20, 75, 200, 500, 1000], unit: 'comidas' },
    { id: 'records', name: 'Récords', hint: 'Veces que superaste tu carga máxima', value: personalRecords(history.workoutSessions).length, tiers: [1, 5, 15, 30, 60], unit: 'récords' },
    { id: 'volume', name: 'Carga total', hint: 'Todo el peso que has movido', value: totalVolumeKg(history.workoutSessions), tiers: [1000, 5000, 20000, 50000, 100000, 250000], unit: 'kg' },
    ...(proteinTarget ? [{ id: 'protein', name: 'Proteína al día', hint: 'Días que llegaste a tu meta de proteína', value: proteinDays, tiers: [1, 7, 30, 90], unit: 'días' }] : []),
    { id: 'sleep', name: 'Buen descanso', hint: 'Noches registradas', value: new Set(history.sleepEntries.filter((entry) => entry.source !== 'apple_health').map((entry) => localDateKey(new Date(entry.endedAt)))).size, tiers: [1, 7, 30, 90, 180, 365], unit: 'noches' },
    { id: 'habits', name: 'Hábitos', hint: 'Veces que cumpliste un hábito', value: (history.habitLogs ?? []).filter(({ size }) => size !== 'rest').length, tiers: [1, 15, 50, 150, 400, 1000], unit: 'veces' },
    { id: 'comeback', name: 'De vuelta', hint: 'Volver después de una pausa también cuenta', value: streak.comebacks, tiers: [1, 3], unit: 'regresos' },
  ];
}

const SINGULAR: Record<string, string> = { días: 'día', sesiones: 'sesión', semanas: 'semana', comidas: 'comida', noches: 'noche', veces: 'vez', récords: 'récord', regresos: 'regreso' };
export const countLabel = (value: number, unit: string): string => value === 1 ? translate(`1 ${SINGULAR[unit] ?? unit}`) : `${value.toLocaleString(uiLocale())} ${translate(unit)}`;

export function earnedTrophies(series: TrophySeries[]): Trophy[] {
  return series.flatMap((item) => item.tiers
    .filter((threshold) => item.value >= threshold)
    .map((threshold) => ({ id: `${item.id}-${threshold}`, seriesId: item.id, name: item.name, description: countLabel(threshold, item.unit), threshold, tier: item.tiers.indexOf(threshold) + 1, tierCount: item.tiers.length })));
}

export function computeLevel(history: EngagementHistory): Level {
  const trained = history.workoutSessions.filter(isTrainingSession);
  let points = trained.length * 50 + completeWeeks(trained, history.profile.weeklyTrainingDays) * 100;
  // Con tope diario: registrar de más no debe convertirse en el juego.
  mealsByDay(history.meals).forEach((meals) => { points += Math.min(5, meals.length) * 10; });
  points += new Set(history.weightEntries.map((entry) => localDateKey(new Date(entry.recordedAt)))).size * 5;
  points += new Set(history.sleepEntries.filter((entry) => entry.source !== 'apple_health').map((entry) => localDateKey(new Date(entry.endedAt)))).size * 5;
  const startOf = (level: number) => 75 * level * (level - 1);
  let number = 1;
  while (points >= startOf(number + 1)) number += 1;
  return { number, name: LEVEL_NAMES[Math.min(LEVEL_NAMES.length - 1, Math.floor((number - 1) / 2))], points, levelStart: startOf(number), nextLevel: startOf(number + 1) };
}

// ---------- Metas personales ----------
export type GoalKind = 'sessions' | 'mealDays' | 'streak' | 'weight' | 'load';

export interface PersonalGoal {
  id: string;
  kind: GoalKind;
  /** kg para peso y carga; conteo para el resto. */
  target: number;
  /** Punto de partida en metas de peso y carga. */
  start?: number;
  exerciseSlug?: string;
  exerciseName?: string;
  createdAt: string;
  deadline?: string;
  completedAt?: string;
}

export function bestLoadKg(sessions: WorkoutSession[], slug: string): number {
  return Math.max(0, ...sessions.flatMap((session) => session.exerciseResults ?? []).filter((result) => result.exerciseSlug === slug).flatMap((result) => result.sets ?? []).filter((set) => set.completedReps > 0).map((set) => set.loadKg ?? 0));
}

export function goalProgress(goal: PersonalGoal, history: EngagementHistory, streak: Streak): { value: number; ratio: number; done: boolean } {
  const since = startOfDay(new Date(goal.createdAt)).getTime();
  const result = (value: number, ratio: number) => ({ value, ratio: Math.min(1, Math.max(0, ratio)), done: Boolean(goal.completedAt) || ratio >= 1 });
  if (goal.kind === 'sessions') {
    const value = history.workoutSessions.filter((session) => isTrainingSession(session) && Date.parse(session.completedAt) >= since).length;
    return result(value, value / goal.target);
  }
  if (goal.kind === 'mealDays') {
    const value = new Set(history.meals.filter((meal) => Date.parse(meal.occurredAt) >= since).map((meal) => localDateKey(new Date(meal.occurredAt)))).size;
    return result(value, value / goal.target);
  }
  if (goal.kind === 'streak') return result(streak.current, streak.current / goal.target);
  const start = goal.start ?? 0;
  const value = goal.kind === 'weight' ? history.weightEntries[0]?.weightKg ?? history.profile.weightKg : bestLoadKg(history.workoutSessions, goal.exerciseSlug ?? '') || start;
  if (Math.abs(goal.target - start) < 0.05) return result(value, 1);
  return result(value, (value - start) / (goal.target - start));
}

/** Peso mínimo que aceptamos como meta: IMC 18.5. */
export const minimumGoalWeightKg = (heightCm: number): number => Math.ceil(18.5 * (heightCm / 100) ** 2);
