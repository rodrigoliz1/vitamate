import { goalProgress, habitStatus, quitName, quitStats, isTrainingSession, localDateKey, minimumGoalWeightKg, routineFor, summarizeNutritionDay, translate, uiLocale, weeklyMealPlanForDate, type EngagementHistory, type Streak } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import type { CoachChatContext, ProfileChanges } from './api';

/** Versión de acciones que esta app sabe aplicar. */
export const ACTIONS_VERSION = 3;
const RECENT_MS = 4 * 86_400_000;

/** Lo que el coach necesita para corregir, borrar o recordar lo correcto. */
export function coachAssistantContext(snapshot: VitamateSnapshot, history: EngagementHistory, streak: Streak): Pick<CoachChatContext, 'actionsVersion' | 'records' | 'reminders' | 'goals' | 'streak' | 'routine' | 'minimumGoalWeightKg' | 'mealPlanContext'> {
  const since = Date.now() - RECENT_MS;
  const profile = snapshot.profile!;
  const routine = routineFor(profile);
  const recent = <T,>(items: T[], date: (item: T) => string, limit: number) => items.filter((item) => Date.parse(date(item)) >= since).sort((left, right) => date(right).localeCompare(date(left))).slice(0, limit);
  return {
    actionsVersion: ACTIONS_VERSION,
    records: {
      meals: recent(snapshot.meals, (meal) => meal.occurredAt, 12).map(({ id, name, mealType, occurredAt, calories, proteinG }) => ({ id, name: name.slice(0, 160), mealType, occurredAt, calories, proteinG })),
      workouts: recent(snapshot.workoutSessions, (session) => session.completedAt, 6).map(({ id, workoutTitle, completedAt, durationMinutes, source }) => ({ id, title: workoutTitle.slice(0, 160), completedAt, durationMinutes, editable: source !== 'apple_health' })),
      sleep: recent(snapshot.sleepEntries, (entry) => entry.endedAt, 3).map(({ id, endedAt, durationMinutes }) => ({ id, endedAt, durationMinutes })),
      weights: snapshot.weightEntries.slice(0, 5).map(({ id, weightKg, recordedAt }) => ({ id, weightKg, recordedAt })),
    },
    reminders: snapshot.reminders.slice(0, 20).map(({ id, title, times, weekdays, enabled }) => ({ id, title, times, weekdays, enabled })),
    goals: snapshot.engagement.goals.slice(0, 8).map((goal) => {
      const progress = goalProgress(goal, history, streak);
      return { id: goal.id, kind: goal.kind, target: goal.target, progress: Math.round(progress.value * 10) / 10, deadline: goal.deadline, done: progress.done };
    }),
    streak: { days: streak.current, activeToday: streak.activeToday },
    routine: { trainingDays: routine.trainingDays, trainingTime: routine.trainingTime, mealTimes: routine.meals.filter(({ enabled }) => enabled).map(({ type, time }) => `${type} ${time}`) },
    minimumGoalWeightKg: minimumGoalWeightKg(profile.heightCm),
    mealPlanContext: mealPlanContext(snapshot),
  };
}

/** Sólo la opción elegida de cada comida: el plan completo no cabe en cada mensaje. */
function mealPlanContext(snapshot: VitamateSnapshot): string | undefined {
  const plan = weeklyMealPlanForDate(snapshot.mealPlans);
  if (!plan) return undefined;
  const value = JSON.stringify({ weekStart: plan.weekStart, days: plan.days.map((day) => ({ dateKey: day.dateKey, label: day.label, plan: { meals: day.plan.meals.map((slot) => {
    const { id, name, calories, proteinG, carbohydratesG, fatG, ingredients, prepMinutes, difficulty } = slot.options[slot.selectedOptionIndex] ?? slot.options[0];
    return { id: slot.id, mealType: slot.mealType, target: slot.target, selectedOptionIndex: 0, options: [{ id, name, calories, proteinG, carbohydratesG, fatG, ingredients, prepMinutes, difficulty }] };
  }) } })) });
  return value.length <= 60_000 ? value : undefined;
}

export function planHasSlot(snapshot: VitamateSnapshot, slotId: string): boolean {
  return Boolean(weeklyMealPlanForDate(snapshot.mealPlans)?.days.some((day) => day.plan.meals.some((slot) => slot.id === slotId)));
}

/** Ideas para empezar, según la hora y lo que falta registrar. */
export function coachSuggestions(snapshot: VitamateSnapshot, now = new Date()): string[] {
  const profile = snapshot.profile!;
  const hour = now.getHours();
  const today = localDateKey(now);
  const eaten = summarizeNutritionDay(snapshot.meals);
  const trained = snapshot.workoutSessions.some((session) => isTrainingSession(session) && localDateKey(new Date(session.completedAt)) === today);
  const lastWeight = snapshot.weightEntries[0];
  const proteinLeft = (snapshot.nutritionTarget?.proteinG ?? 0) - eaten.proteinG;
  const ideas = [
    hour < 12 && 'Planea mi día',
    routineFor(profile).trainingDays.includes(now.getDay()) && !trained && hour < 21 && '¿Qué me toca entrenar hoy?',
    hour >= 12 && proteinLeft > 25 && '¿Cómo completo mi proteína?',
    hour >= 19 && '¿Cómo me fue hoy?',
    (!lastWeight || now.getTime() - Date.parse(lastWeight.recordedAt) > 7 * 86_400_000) && 'Quiero registrar mi peso',
    [0, 1].includes(now.getDay()) && 'Revisa mi semana',
    '¿En qué me enfoco ahora?',
    'Sé honesto con mi progreso',
  ].filter((idea): idea is string => Boolean(idea));
  return ideas.slice(0, 3).map((idea) => translate(idea));
}

const OPTION_LABELS: Record<string, string> = {
  fat_loss: 'Perder grasa', muscle_gain: 'Ganar músculo', recomposition: 'Recomposición corporal', fitness: 'Mejorar condición física', maintain: 'Mantenerme', habits: 'Crear hábitos', strength: 'Ganar fuerza',
  sedentary: 'Mayormente sentado/a', light: 'Actividad ligera', moderate: 'Actividad moderada', high: 'Actividad alta', very_high: 'Actividad muy alta',
  gym: 'Gimnasio', home: 'En casa', sport: 'Deporte', outdoor: 'Al aire libre', mixed: 'Combinado',
  omnivore: 'Omnívoro', vegetarian: 'Vegetariano', vegan: 'Vegano', pescatarian: 'Pescetariano', other: 'Otro',
  motivating: 'Motivador', direct: 'Directo', calm: 'Tranquilo', technical: 'Técnico', brief: 'Breve',
};
const FIELD_LABELS: Record<keyof ProfileChanges, string> = {
  primaryGoal: 'Objetivo principal', activityLevel: 'Actividad cotidiana', trainingDays: 'Días de entrenamiento', trainingTime: 'Hora de entrenar', trainingMinutes: 'Minutos por sesión', trainingPreference: 'Dónde entrenas',
  dietaryPattern: 'Patrón alimenticio', mealsPerDay: 'Comidas al día', weeklyFoodBudgetMxn: 'Presupuesto semanal', coachStyle: 'Estilo de VITACOACH', allergies: 'Alergias', dislikedFoods: 'No te gusta', favoriteFoods: 'Favoritos',
};
export function describeChanges(changes: ProfileChanges): Array<{ key: string; label: string; value: string }> {
  return (Object.keys(FIELD_LABELS) as Array<keyof ProfileChanges>).filter((key) => changes[key] !== undefined).map((key) => {
    const value = changes[key];
    const shown = key === 'trainingDays' ? weekdaysText(changes.trainingDays!)
      : key === 'weeklyFoodBudgetMxn' ? `$${Number(value).toLocaleString(uiLocale())} MXN`
      : Array.isArray(value) ? value.join(', ') || translate('Ninguno')
      : typeof value === 'number' ? String(value) : translate(OPTION_LABELS[value as string] ?? (value as string));
    return { key, label: FIELD_LABELS[key], value: shown };
  });
}

export function weekdaysText(days: number[]): string {
  if (days.length === 7) return translate('Todos los días');
  const format = new Intl.DateTimeFormat(uiLocale(), { weekday: 'short' });
  return [...days].sort((left, right) => (left || 7) - (right || 7)).map((day) => format.format(new Date(2026, 0, 4 + day))).join(', ');
}


export const savedLabel = (kind: 'meal' | 'workout' | 'sleep' | 'weight' | 'reminder' | 'goal'): string => ({ meal: 'Comida eliminada', workout: 'Actividad eliminada', sleep: 'Sueño eliminado', weight: 'Peso eliminado', reminder: 'Recordatorio eliminado', goal: 'Meta eliminada' })[kind];

/** Hábitos en curso y los planes para dejar algo que la persona aceptó compartir. Los demás ni se mencionan. */
export function careContext({ habits, habitLogs, quits, quitEvents }: VitamateSnapshot, cycle: string[] = []): string[] {
  return [
    ...cycle,
    ...habits.filter(({ archivedAt }) => !archivedAt).slice(0, 6).map((habit) => { const { size, strength, comeback, due } = habitStatus(habit, habitLogs); return `Hábito «${habit.name}» (mínimo: ${habit.tiny}). Arraigo ${strength}/100. ${size ? 'Hoy ya está marcado.' : due ? comeback ? 'Faltó la última vez y hoy toca.' : 'Hoy toca y falta.' : 'Hoy no toca.'}`.slice(0, 400); }),
    ...quits.filter(({ endedAt, shareWithCoach }) => !endedAt && shareWithCoach).slice(0, 4).map((quit) => { const stats = quitStats(quit, quitEvents); return `Quiere ${quit.mode === 'quit' ? 'dejar' : 'reducir'}: ${quitName(quit)}. ${stats.goodDays} de ${stats.totalDays} días a favor, ${stats.days} seguidos. Razones: ${quit.reasons.join(', ') || 'sin anotar'}. Planes: ${quit.plans.map(({ trigger, action }) => `${trigger}: ${action}`).join('; ') || 'ninguno'}.${quit.medical ? ' Riesgo al suspender de golpe: requiere acompañamiento médico.' : ''}`.slice(0, 600); }),
  ];
}
