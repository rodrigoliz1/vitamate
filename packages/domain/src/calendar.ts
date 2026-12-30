import type { EngagementHistory } from './engagement/progress.js';
import { addDays, startOfDay } from './engagement/routine.js';
import { t, translate, uiLocale } from './i18n.js';
import { isTrainingSession, localDateKey, startOfLocalWeek, summarizeNutritionDay, type DailyNutritionSummary, type MealEntry, type NutritionTarget, type UserProfile, type WorkoutSession } from './index.js';
import { isAdult, type IntimacyEntry } from './intimacy.js';
import { formatWeight, METRIC_UNITS } from './units.js';

export type ProgressPose = 'front' | 'side' | 'back';
export const POSES: Record<ProgressPose, string> = { front: 'De frente', side: 'De lado', back: 'De espalda' };
/** `url` es un enlace que vence; el archivo está en un almacén aparte. */
export interface ProgressPhoto { id: string; day: string; pose: ProgressPose; url: string }

/** `both` llena el día; con uno solo es un punto. */
export type DayMark = 'none' | 'workout' | 'food' | 'both';
export interface CalendarDay { key: string; workout: boolean; food: boolean; mark: DayMark; intimacy: number }

/** Se cumplió el plan si las calorías quedaron cerca de la meta y la proteína no se quedó corta.
 * Sin meta calculada basta con haber registrado las comidas del día. */
export function foodDayDone(meals: MealEntry[], key: string, target: NutritionTarget | null, mealsPerDay: number): boolean {
  if (!meals.length) return false;
  if (target?.status !== 'calculated' || !target.calories) return meals.length >= Math.min(3, Math.max(1, mealsPerDay));
  const day = summarizeNutritionDay(meals, key);
  return day.calories >= target.calories * .85 && day.calories <= target.calories * 1.12 && day.proteinG >= (target.proteinG ?? 0) * .8;
}

function byDay<T>(items: T[], at: (item: T) => string): Map<string, T[]> {
  const days = new Map<string, T[]>();
  for (const item of items) { const key = localDateKey(new Date(at(item))); const list = days.get(key); if (list) list.push(item); else days.set(key, [item]); }
  return days;
}

type CalendarHistory = Pick<EngagementHistory, 'profile' | 'nutritionTarget' | 'meals' | 'workoutSessions'> & { intimacy?: IntimacyEntry[] };
/** Marca de cada día con registros. Los que no aparecen no tienen nada. */
export function calendarDays(history: CalendarHistory): Map<string, CalendarDay> {
  const workouts = byDay(history.workoutSessions.filter(isTrainingSession), ({ completedAt }) => completedAt);
  const meals = byDay(history.meals, ({ occurredAt }) => occurredAt);
  const intimate = byDay(history.intimacy ?? [], ({ at }) => at);
  const days = new Map<string, CalendarDay>();
  for (const key of new Set([...workouts.keys(), ...meals.keys(), ...intimate.keys()])) {
    const workout = workouts.has(key);
    const food = foodDayDone(meals.get(key) ?? [], key, history.nutritionTarget, history.profile.mealsPerDay);
    days.set(key, { key, workout, food, mark: workout && food ? 'both' : workout ? 'workout' : food ? 'food' : 'none', intimacy: intimate.get(key)?.length ?? 0 });
  }
  return days;
}

/** Días del mes en semanas de lunes a domingo; `null` rellena los huecos. */
export function monthGrid(year: number, month: number): Array<string | null> {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return [...Array.from({ length: lead }, () => null), ...Array.from({ length: count }, (_, index) => localDateKey(new Date(year, month, index + 1)))];
}

export interface CalendarTotals { both: number; workout: number; food: number; intimacy: number }
/** Cuántos días de cada tipo hay en un periodo; `prefix` es `2026` o `2026-12`. */
export function calendarTotals(days: Map<string, CalendarDay>, prefix: string): CalendarTotals {
  const totals = { both: 0, workout: 0, food: 0, intimacy: 0 };
  for (const day of days.values()) if (day.key.startsWith(prefix)) { if (day.mark === 'both') totals.both += 1; if (day.workout) totals.workout += 1; if (day.food) totals.food += 1; totals.intimacy += day.intimacy; }
  return totals;
}

export interface DayDetail { key: string; sessions: WorkoutSession[]; nutrition: DailyNutritionSummary; meals: number; sleepMinutes: number | null; weightKg: number | null }
export function dayDetail(history: EngagementHistory, key: string): DayDetail {
  const same = (value: string) => localDateKey(new Date(value)) === key;
  const sleep = history.sleepEntries.filter(({ endedAt }) => same(endedAt));
  return {
    key, sessions: history.workoutSessions.filter(({ completedAt }) => same(completedAt)), nutrition: summarizeNutritionDay(history.meals, key), meals: history.meals.filter(({ occurredAt }) => same(occurredAt)).length,
    sleepMinutes: sleep.length ? sleep.reduce((sum, { durationMinutes }) => sum + durationMinutes, 0) : null, weightKg: history.weightEntries.find(({ recordedAt }) => same(recordedAt))?.weightKg ?? null,
  };
}

// ---------- Resumen semanal de VITACOACH ----------

/** Sale el domingo a partir de esta hora y se puede recibir hasta el miércoles. */
export const REVIEW_HOUR = 18;
/** Lunes de la semana que toca resumir, o nulo si todavía no toca. */
export function reviewWeekKey(now = new Date()): string | null {
  const monday = startOfLocalWeek(now);
  const day = (now.getDay() + 6) % 7;
  if (day === 6 && now.getHours() >= REVIEW_HOUR) return localDateKey(monday);
  return day <= 2 ? localDateKey(addDays(monday, -7)) : null;
}

export interface WeekStats {
  week: string; sessions: number; planned: number; minutes: number; previousSessions: number; foodDays: number; loggedDays: number;
  days: DayMark[]; averageKcal: number | null; targetKcal: number | null; sleepMinutes: number | null; weightKg: number | null; weightChangeKg: number | null;
}
const atKey = (key: string) => { const [year, month, day] = key.split('-').map(Number); return new Date(year, month - 1, day); };
export function weekStats(history: EngagementHistory, week: string): WeekStats {
  const start = atKey(week);
  const inside = (value: string, from: Date) => { const at = Date.parse(value); return at >= from.getTime() && at < addDays(from, 7).getTime(); };
  const sessionsIn = (from: Date) => history.workoutSessions.filter((session) => isTrainingSession(session) && inside(session.completedAt, from));
  const sessions = sessionsIn(start);
  const keys = Array.from({ length: 7 }, (_, index) => localDateKey(addDays(start, index)));
  const meals = history.meals.filter(({ occurredAt }) => inside(occurredAt, start));
  const days = calendarDays({ ...history, meals, workoutSessions: sessions });
  const logged = keys.filter((key) => meals.some(({ occurredAt }) => localDateKey(new Date(occurredAt)) === key));
  const calories = logged.reduce((sum, key) => sum + summarizeNutritionDay(meals, key).calories, 0);
  const sleep = history.sleepEntries.filter(({ endedAt }) => inside(endedAt, start));
  const weights = [...history.weightEntries].sort((left, right) => right.recordedAt.localeCompare(left.recordedAt));
  const latest = weights.find(({ recordedAt }) => inside(recordedAt, start));
  const before = latest && weights.find(({ recordedAt }) => Date.parse(recordedAt) < start.getTime() && Date.parse(recordedAt) >= addDays(start, -35).getTime());
  return {
    week, sessions: sessions.length, planned: history.profile.weeklyTrainingDays, minutes: sessions.reduce((sum, { durationMinutes }) => sum + durationMinutes, 0), previousSessions: sessionsIn(addDays(start, -7)).length,
    foodDays: keys.filter((key) => days.get(key)?.food).length, loggedDays: logged.length, days: keys.map((key) => days.get(key)?.mark ?? 'none'),
    averageKcal: logged.length ? Math.round(calories / logged.length) : null, targetKcal: history.nutritionTarget?.status === 'calculated' ? history.nutritionTarget.calories : null,
    sleepMinutes: sleep.length >= 3 ? Math.round(sleep.reduce((sum, { durationMinutes }) => sum + durationMinutes, 0) / sleep.length) : null,
    weightKg: latest?.weightKg ?? null, weightChangeKg: latest && before ? Math.round((latest.weightKg - before.weightKg) * 10) / 10 : null,
  };
}

/** Quien cuida su relación con la comida, o es menor, no recibe comentarios sobre peso ni calorías. */
export const talksAboutWeight = (profile: UserProfile): boolean => isAdult(profile) && !profile.safetyFlags.includes('eating_disorder') && !profile.safetyFlags.includes('pregnancy_or_breastfeeding');

const OPENING: Record<UserProfile['coachStyle'], string> = {
  motivating: 'Cerraste otra semana y eso ya cuenta.', direct: 'Va tu semana, sin rodeos.', calm: 'Con calma, veamos cómo te fue.', technical: 'Estos son tus datos de la semana.', brief: 'Tu semana en corto.',
};
export function coachWeekMessage(history: EngagementHistory, stats: WeekStats): string {
  const { profile } = history;
  const start = atKey(stats.week);
  const date = (value: Date) => new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' }).format(value);
  const lines = [t`Hola, ${profile.preferredName}. ${translate(OPENING[profile.coachStyle])} Del ${date(start)} al ${date(addDays(start, 6))}:`];
  const planned = Math.max(1, stats.planned);
  const trained = !stats.sessions ? 'Entrenamiento: esta semana no hubo sesiones registradas.' : stats.sessions >= planned ? t`Entrenamiento: ${stats.sessions} de ${planned} sesiones, ${stats.minutes} min. Cumpliste tu semana.` : t`Entrenamiento: ${stats.sessions} de ${planned} sesiones, ${stats.minutes} min.`;
  const change = stats.sessions - stats.previousSessions;
  const compared = !stats.sessions || !stats.previousSessions || !change ? '' : change > 0 ? change === 1 ? 'Una más que la semana anterior.' : t`${change} más que la semana anterior.` : change === -1 ? 'Una menos que la semana anterior.' : t`${-change} menos que la semana anterior.`;
  const facts = [[translate(trained), translate(compared)].filter(Boolean).join(' ')];
  if (!stats.loggedDays) facts.push('Alimentación: no registraste comidas, así que no puedo decirte cómo te fue.');
  else facts.push(stats.foodDays === 1 ? t`Alimentación: cumpliste tu plan 1 día y registraste ${stats.loggedDays} de 7.` : t`Alimentación: cumpliste tu plan ${stats.foodDays} días y registraste ${stats.loggedDays} de 7.`);
  if (stats.sleepMinutes) facts.push(t`Sueño: ${Math.floor(stats.sleepMinutes / 60)} h ${stats.sleepMinutes % 60} min en promedio.`);
  const weight = talksAboutWeight(profile);
  if (weight && stats.weightChangeKg !== null && stats.weightKg !== null) {
    const unit = (profile.measurement ?? METRIC_UNITS).weight;
    const now = formatWeight(stats.weightKg, unit);
    const moved = formatWeight(Math.abs(stats.weightChangeKg), unit);
    const down = stats.weightChangeKg <= -.2;
    const up = stats.weightChangeKg >= .2;
    const good = (profile.primaryGoal === 'fat_loss' && down) || (profile.primaryGoal === 'muscle_gain' && up) || (profile.primaryGoal === 'maintain' && !down && !up);
    const line = down ? t`Peso: ${now}, ${moved} menos que la última vez.` : up ? t`Peso: ${now}, ${moved} más que la última vez.` : t`Peso: ${now}, estable.`;
    facts.push(good ? `${line} ${translate('Va en la dirección de tu meta.')}` : line);
  }
  lines.push(facts.map((fact) => `- ${translate(fact)}`).join('\n'));
  // Un solo enfoque, el que más mueve la aguja.
  const focus = !stats.loggedDays && !stats.sessions ? 'Para esta semana, algo pequeño: una sesión corta o registrar una comida al día. Con eso retomamos.'
    : stats.sleepMinutes !== null && stats.sleepMinutes < 390 ? 'Para esta semana, prioriza dormir media hora más. Te va a ayudar a entrenar mejor y a tener menos antojos.'
    : stats.sessions < planned ? stats.sessions === planned - 1 ? 'Para esta semana, te faltó sólo una sesión: agenda desde hoy el día y la hora.' : 'Para esta semana, elige dos días fijos y protégelos. Si un día no da, 20 minutos también cuentan.'
    : stats.loggedDays < 4 ? 'Para esta semana, registra tus comidas al menos cuatro días. Así puedo ajustar tu plan con datos y no con suposiciones.'
    : stats.foodDays < 4 ? 'Para esta semana, deja listas dos comidas con proteína desde el domingo. Es lo que más ayuda a cumplir entre semana.'
    : 'Vas muy bien. Para esta semana, repite lo que hiciste y cuida tu descanso.';
  lines.push(translate(focus), translate('¿Cómo te sentiste? Cuéntame y ajustamos lo que haga falta.'));
  if (talksAboutWeight(profile)) lines.push(translate('Si quieres, agrega una foto de tu progreso. Es opcional y sólo la ves tú.'));
  return lines.join('\n\n');
}

/** Primer y último registro de cada postura, para comparar. */
export function photoPairs(photos: ProgressPhoto[]): Array<{ pose: ProgressPose; first: ProgressPhoto; last: ProgressPhoto }> {
  return (Object.keys(POSES) as ProgressPose[]).flatMap((pose) => {
    const list = photos.filter((photo) => photo.pose === pose).sort((left, right) => left.day.localeCompare(right.day));
    return list.length > 1 ? [{ pose, first: list[0], last: list[list.length - 1] }] : [];
  });
}
export const isPastDay = (key: string, now = new Date()): boolean => key <= localDateKey(startOfDay(now));
