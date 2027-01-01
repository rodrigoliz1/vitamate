import { localDateKey, startOfLocalWeek, type DailyMealPlanSlot, type MealEntry, type MealPlanOption, type NutritionTarget, type PrimaryGoal, type UserProfile, type WeeklyMealPlan, type WeeklyMealPlanDay, type WorkoutExercise, type WorkoutPlan, type WorkoutSession } from '../index.js';
import { t } from '../i18n.js';
import { foodById } from '../meals/foods.js';
import { optionTotals, dietDayTotals } from './diet.js';
import type { DietItem, DietMeal, DietOption, DietPlan, PatientPlan, ProKind, ProMine, TrainingExercise, TrainingPlan, TrainingWeekPlan } from './types.js';

const DAY = 86_400_000;
const noon = (key: string) => Date.parse(`${key}T12:00:00Z`);
const plus = (key: string, days: number) => new Date(noon(key) + days * DAY).toISOString().slice(0, 10);
const mondayOf = (key: string) => plus(key, -((new Date(noon(key)).getUTCDay() + 6) % 7));

/** El plan vigente de una categoría: uno solo, el que la persona sigue. */
export const followedPlan = (pro: Pick<ProMine, 'plans'>, kind: ProKind): PatientPlan | null => pro.plans.find((plan) => plan.kind === kind && plan.state === 'active') ?? null;
export const planCovers = (plan: Pick<PatientPlan, 'starts' | 'ends'>, day: string): boolean => day >= plan.starts && (!plan.ends || day <= plan.ends);
/** Los planes de semanas completas caen en su día de la semana; los demás corren desde la fecha de inicio. */
export function dietDayIndex(plan: DietPlan, starts: string, day: string): number {
  const size = plan.days.length, from = size % 7 === 0 ? mondayOf(starts) : starts;
  return ((Math.round((noon(day) - noon(from)) / DAY) % size) + size) % size;
}
/** Al terminar las semanas escritas se repite la última. */
export const trainingWeekOf = (plan: TrainingPlan, starts: string, day: string): TrainingWeekPlan => plan.weeks[Math.min(plan.weeks.length - 1, Math.max(0, Math.round((noon(mondayOf(day)) - noon(mondayOf(starts))) / (7 * DAY))))];

const short = (id: string) => id.slice(0, 8);
export const proSlotId = (planId: string, day: string, mealId: string): string => `pro-${short(planId)}-${day}-${mealId}`;
export const proDayId = (planId: string, dayId: string): string => `pro-${short(planId)}-${dayId}`;
export const fromProfessional = (id: string | undefined): boolean => Boolean(id?.startsWith('pro-'));

export function dietLine(item: DietItem): string {
  const state = item.state === 'raw' ? ` ${t`en crudo`}` : item.state === 'cooked' ? ` ${t`ya cocido`}` : '';
  const name = item.name.charAt(0).toLowerCase() + item.name.slice(1);
  if (item.unit === 'g' || item.unit === 'ml') return `${item.quantity} ${item.unit} de ${name}${state}`;
  const plain = ` ${item.quantity <= 1 ? item.unit : item.unit === 'porción' ? 'porciones' : `${item.unit}s`} de`;
  return `${item.quantity}${plain} ${name}${state}${item.grams === null ? '' : ` (${item.grams} g)`}`;
}
/** Cuánto es en la unidad del catálogo, para la lista del súper. */
function planned(item: DietItem) {
  const food = item.foodId ? foodById(item.foodId) : undefined;
  if (!food || item.grams === null) return null;
  return { foodId: item.foodId!, amount: food.unit === 'pieza' ? item.grams / (food.gramsPerPiece || 1) : item.grams };
}
function menuOption(option: DietOption, meal: DietMeal, slot: string): MealPlanOption {
  const totals = optionTotals(option);
  return {
    id: `${slot}-${option.id}`, name: option.name || option.items.slice(0, 3).map(({ name }) => name).join(', ') || meal.label, mealType: meal.mealType,
    calories: Math.round(totals.kcal), proteinG: Math.round(totals.protein), carbohydratesG: Math.round(totals.carbs), fatG: Math.round(totals.fat),
    ingredients: option.items.map(dietLine), items: option.items.map(planned), steps: [...option.steps, ...(option.note ? [option.note] : []), ...(meal.note ? [meal.note] : [])], prepMinutes: 0, difficulty: 'basic', imageUrl: null,
  };
}
export type ProChoices = Readonly<Record<string, string>>;
function menuDay(plan: PatientPlan<DietPlan>, day: string, label: string, choices: ProChoices): WeeklyMealPlanDay {
  const source = plan.value.days[dietDayIndex(plan.value, plan.starts, day)], totals = dietDayTotals(source), target = plan.value.target;
  const meals = source.meals.map((meal): DailyMealPlanSlot => {
    const slot = proSlotId(plan.id, day, meal.id), options = meal.options.map((option) => menuOption(option, meal, slot));
    const chosen = Math.max(0, options.findIndex(({ id }) => id === choices[slot]));
    return {
      id: slot, label: meal.time ? `${meal.label} · ${meal.time}` : meal.label, mealType: meal.mealType, selectedOptionIndex: 0, options: [options[chosen], options[(chosen + 1) % options.length]], authorized: options,
      target: { calories: options[0].calories, proteinG: options[0].proteinG, carbohydratesG: options[0].carbohydratesG, fatG: options[0].fatG },
    };
  });
  return { dateKey: day, label, plan: { id: `${plan.id}-${day}`, dateKey: day, status: 'ready', meals, note: plan.value.notes, target: { calories: target.calories ?? Math.round(totals.kcal), proteinG: target.proteinG ?? Math.round(totals.protein), carbohydratesG: target.carbohydratesG ?? Math.round(totals.carbs), fatG: target.fatG ?? Math.round(totals.fat) } } };
}
const LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

const doseOf = (one: TrainingExercise) => [one.loadKg === null ? '' : `${one.loadKg} kg`, one.rpe === null ? '' : `RPE ${one.rpe}`, one.rir === null ? '' : `RIR ${one.rir}`, one.tempo ? t`Tempo ${one.tempo}` : ''].filter(Boolean).join(' · ');
export function workoutExercise(one: TrainingExercise, known?: { instructions: string[]; note: string }): WorkoutExercise {
  const range = one.repsMin === null ? (one.seconds === null ? '—' : one.seconds >= 120 ? `${Math.round(one.seconds / 60)} min` : `${one.seconds} s`) : one.repsMin === one.repsMax ? String(one.repsMin) : `${one.repsMin}–${one.repsMax}`;
  return {
    id: one.id, slug: one.slug, name: one.name, sets: one.sets, repRange: range, targetReps: one.repsMin, targetSeconds: one.repsMin === null ? one.seconds : null, restSeconds: one.restSeconds,
    ...(one.repsMin === null ? {} : { progressionMinReps: one.repsMin, progressionMaxReps: one.repsMax ?? one.repsMin }),
    note: [doseOf(one), one.note || known?.note || ''].filter(Boolean).join('. '), instructions: known?.instructions ?? [], mediaUrl: null, prescribed: { loadKg: one.loadKg }, ...(one.alternatives.length ? { alternatives: one.alternatives } : {}),
  };
}

export interface Managed { mealPlans: WeeklyMealPlan[]; nutritionTarget: NutritionTarget | null; workoutPlan: WorkoutPlan | null; profile: UserProfile | null }
/**
 * Lo que la app muestra cuando alguien sigue el plan de un profesional. Es una vista: el plan propio no se toca,
 * así que dejar de seguirlo lo regresa tal como estaba. Nutrición y entrenamiento se sustituyen por separado.
 */
export function withProPlans<T extends Managed>(snapshot: T, pro: Pick<ProMine, 'plans'>, now = new Date(), choices: ProChoices = {}, known: (slug: string) => { instructions: string[]; note: string } | undefined = () => undefined): T {
  const today = localDateKey(now);
  let next = snapshot;
  const diet = followedPlan(pro, 'nutrition') as PatientPlan<DietPlan> | null;
  if (diet) {
    const monday = localDateKey(startOfLocalWeek(now));
    const weeks = [monday, plus(monday, 7)].flatMap((start): WeeklyMealPlan[] => {
      const own = snapshot.mealPlans.find((week) => week.weekStart === start), days = LABELS.map((label, index) => ({ label, day: plus(start, index) }));
      if (!days.some(({ day }) => planCovers(diet, day))) return own ? [own] : [];
      return [{ id: `pro-${short(diet.id)}-${start}`, weekStart: start, version: `pro-${diet.version}`, days: days.flatMap(({ label, day }) => { const kept = own?.days.find(({ dateKey }) => dateKey === day); return planCovers(diet, day) ? [menuDay(diet, day, label, choices)] : kept ? [kept] : [{ dateKey: day, label, plan: { id: `empty-${day}`, dateKey: day, status: 'ready' as const, target: null, meals: [], note: '' } }]; }) }];
    });
    next = { ...next, mealPlans: [...snapshot.mealPlans.filter(({ weekStart }) => !weeks.some((week) => week.weekStart === weekStart)), ...weeks] };
    const target = diet.value.target;
    if (planCovers(diet, today) && target.calories) next = { ...next, nutritionTarget: { status: 'calculated', calories: target.calories, proteinG: target.proteinG, carbohydratesG: target.carbohydratesG, fatG: target.fatG, fiberG: null, waterMl: target.waterMl ?? snapshot.nutritionTarget?.waterMl ?? null, calculationMethod: 'professional', calculationVersion: '1.0.0', assumptions: [], calculatedAt: diet.publishedAt } };
  }
  const training = followedPlan(pro, 'training') as PatientPlan<TrainingPlan> | null;
  if (training && planCovers(training, today)) {
    const week = trainingWeekOf(training.value, training.starts, today);
    next = { ...next, workoutPlan: {
      id: `pro-${training.id}`, status: 'active', name: training.title, goal: (snapshot.profile?.primaryGoal ?? 'maintenance') as PrimaryGoal, createdAt: training.publishedAt, version: 'professional', note: training.value.notes,
      days: week.days.map((day) => ({ id: proDayId(training.id, day.id), title: day.name, focus: [day.weekday === null ? '' : t`${LABELS[day.weekday]}`, day.warmup && t`Calentamiento: ${day.warmup}`, day.cooldown && t`Para cerrar: ${day.cooldown}`].filter(Boolean).join(' · '), durationMinutes: day.minutes, exercises: day.exercises.map((one) => workoutExercise(one, known(one.slug))) })),
    } };
  }
  return next;
}

export interface Adherence { planned: number; done: number; percent: number | null }
const share = (planned: number, done: number): Adherence => ({ planned, done, percent: planned ? Math.round(done / planned * 100) : null });
/** Indicado contra registrado, sólo en días que ya pasaron. Lo que no se registró cuenta como «sin registro», no como incumplido. */
export function dietAdherence(plan: PatientPlan<DietPlan>, meals: readonly MealEntry[], from: string, to: string): Adherence {
  let planned = 0, done = 0;
  const logged = new Set(meals.map(({ planSlotId }) => planSlotId));
  for (let day = from > plan.starts ? from : plan.starts; day <= to && planCovers(plan, day); day = plus(day, 1)) for (const meal of plan.value.days[dietDayIndex(plan.value, plan.starts, day)].meals) { planned += 1; if (logged.has(proSlotId(plan.id, day, meal.id))) done += 1; }
  return share(planned, done);
}
export function trainingAdherence(plan: PatientPlan<TrainingPlan>, sessions: readonly WorkoutSession[], from: string, to: string): Adherence {
  let planned = 0, done = 0;
  for (let monday = mondayOf(from > plan.starts ? from : plan.starts); monday <= to && planCovers({ starts: mondayOf(plan.starts), ends: plan.ends }, monday); monday = plus(monday, 7)) {
    const week = trainingWeekOf(plan.value, plan.starts, monday), finished = plus(monday, 6) <= to;
    const made = new Set(sessions.filter(({ completedAt }) => { const day = localDateKey(new Date(completedAt)); return day >= monday && day <= plus(monday, 6); }).map(({ workoutDayId }) => workoutDayId));
    for (const day of week.days) {
      const did = made.has(proDayId(plan.id, day.id));
      // En la semana en curso sólo cuenta lo que ya tocaba.
      if (!finished && !did && (day.weekday === null || plus(monday, day.weekday) > to)) continue;
      planned += 1; if (did) done += 1;
    }
  }
  return share(planned, done);
}
/** ¿Toca contestar hoy? */
export function formDue(form: { every: string; starts: string; last: string | null }, today: string): boolean {
  if (today < form.starts) return false;
  if (!form.last) return true;
  const gap = { daily: 1, weekly: 7, biweekly: 14, monthly: 30 }[form.every];
  return gap !== undefined && noon(today) - noon(form.last) >= gap * DAY;
}
