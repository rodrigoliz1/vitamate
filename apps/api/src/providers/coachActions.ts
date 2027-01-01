import { z } from 'zod';
import type { CoachAction, CoachContext } from './openaiCoach.js';

/** Lo que VITACOACH puede hacer. El chat y la llamada usan la misma lista: el
 * modelo escribe horas locales y aquí se validan y convierten para la app. */
const when = z.string().max(40).describe('Local date and time in the user timezone, YYYY-MM-DDTHH:mm. Use now when not stated; resolve "ayer", "anoche", "a las 8".');
const mealType = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
const replacesId = z.string().max(80).nullable().describe('Id of the recent entry this corrects. Null for a new entry.');
const days = z.array(z.number().int().min(0).max(6)).max(7);
const text = (max: number) => z.string().min(1).max(max);
const list = z.array(z.string().max(100)).max(20).nullable().describe('The complete new list, keeping previous items unless removed. Null when unchanged.');

const ACTIONS = {
  log_meal: ['Food or drink the user already consumed. One action per meal. name is only the food with brand and quantities, as a menu would say it, never notes such as (estimated). Opens a card to confirm.', z.object({
    name: text(180), mealType, occurredAt: when,
    calories: z.number().min(0).max(10_000), proteinG: z.number().min(0).max(1_000), carbohydratesG: z.number().min(0).max(1_000), fatG: z.number().min(0).max(1_000),
    replacesId,
  })],
  log_workout: ['Physical activity already completed. Estimate conservatively what was not stated; effort 5 when unknown. Opens a card to confirm.', z.object({
    title: text(180), activityType: z.enum(['strength', 'cardio', 'mobility', 'sport', 'other']), occurredAt: when.describe('Local time when it ended, YYYY-MM-DDTHH:mm.'),
    durationMinutes: z.number().min(1).max(1_440), caloriesBurned: z.number().min(0).max(20_000), perceivedEffort: z.number().min(1).max(10),
    replacesId,
  })],
  log_sleep: ['Sleep already completed. With only a duration, it ended now or at the usual waking time.', z.object({
    startedAt: when, endedAt: when, durationMinutes: z.number().min(30).max(1_440),
    quality: z.number().int().min(1).max(5).nullable().describe('Only if described.'), note: z.string().max(300).nullable(),
  })],
  log_weight: ['Body weight the user measured. Saved immediately, no card; also updates their current weight and calorie target.', z.object({
    weightKg: z.number().min(20).max(500).describe('Kilograms; convert when the user speaks in pounds.'), recordedAt: when,
  })],
  delete_entry: ['Remove a record, reminder or goal the user asks to delete, by its exact id in CONTEXT.', z.object({
    kind: z.enum(['meal', 'workout', 'sleep', 'weight', 'reminder', 'goal']), id: text(80),
  })],
  set_reminder: ['Create a recurring reminder, or change one by id.', z.object({
    id: z.string().max(80).nullable(), kind: z.enum(['water', 'medication', 'meal', 'workout', 'custom']), title: text(80), details: z.string().max(200),
    times: z.array(z.string().max(5)).min(1).max(8).describe('HH:mm, 24 h.'), weekdays: days.describe('0 Sunday to 6 Saturday; all seven for daily.'),
  })],
  add_goal: ['Personal goal to track: finished sessions, days logging meals, streak days or body weight (kg).', z.object({
    kind: z.enum(['sessions', 'mealDays', 'streak', 'weight']), target: z.number().min(1).max(1_000), deadline: z.string().max(10).nullable().describe('YYYY-MM-DD or null.'),
  })],
  update_profile: ['Change the user plan or preferences when they ask or state a lasting change. Null for everything unchanged. Opens a card to confirm.', z.object({
    primaryGoal: z.enum(['fat_loss', 'muscle_gain', 'recomposition', 'fitness', 'maintain', 'habits', 'strength']).nullable(),
    activityLevel: z.enum(['sedentary', 'light', 'moderate', 'high', 'very_high']).nullable(),
    trainingDays: days.nullable().describe('Weekdays they train, 0 Sunday to 6 Saturday.'), trainingTime: z.string().max(5).nullable().describe('HH:mm.'),
    trainingMinutes: z.number().int().min(10).max(180).nullable(), trainingPreference: z.enum(['gym', 'home', 'sport', 'outdoor', 'mixed']).nullable(),
    dietaryPattern: z.enum(['omnivore', 'vegetarian', 'vegan', 'pescatarian', 'other']).nullable(), mealsPerDay: z.number().int().min(2).max(6).nullable(),
    weeklyFoodBudgetMxn: z.number().min(100).max(100_000).nullable(), coachStyle: z.enum(['motivating', 'direct', 'calm', 'technical', 'brief']).nullable(),
    allergies: list, dislikedFoods: list, favoriteFoods: list,
  })],
  replace_plan_meal: ['Swap one meal of the current plan and its grocery list, using its exact slotId. Keep similar calories and macros and return a complete practical recipe.', z.object({
    slotId: text(160), name: text(180), mealType, calories: z.number().min(0).max(5_000), proteinG: z.number().min(0).max(500), carbohydratesG: z.number().min(0).max(500), fatG: z.number().min(0).max(500),
    ingredients: z.array(z.string().max(180)).min(1).max(20).describe('With quantities.'), steps: z.array(z.string().max(400)).min(1).max(12),
    prepMinutes: z.number().min(1).max(600), difficulty: z.enum(['basic', 'intermediate', 'advanced']),
  })],
  replace_plan_ingredient: ['Swap an ingredient in the current plan and grocery list.', z.object({
    slotId: z.string().max(160).nullable().describe('Null to change it everywhere.'), ingredientToReplace: text(240).describe('Exact existing text.'), replacementIngredient: text(240).describe('With quantity.'),
  })],
  propose_plan_change: ['Prepare a change request for the professional who manages this plan. Opens a card the user reviews before sending; the plan does not change.', z.object({
    kind: z.enum(['nutrition', 'training']), title: text(120).describe('Short, in the user language.'), detail: text(1_500).describe('What they want to change and why, in the user voice. Only what they said.'),
  })],
} as const satisfies Record<string, readonly [string, z.ZodObject]>;

export type CoachActionType = keyof typeof ACTIONS;
export const COACH_ACTION_TYPES = Object.keys(ACTIONS) as CoachActionType[];
/** Lo que entienden las versiones de la app anteriores a la 2 del protocolo. */
export const LEGACY_ACTION_TYPES: CoachActionType[] = ['log_meal', 'log_workout', 'log_sleep', 'replace_plan_meal', 'replace_plan_ingredient'];
export type ManagedKind = 'nutrition' | 'training';
/** Un plan profesional vigente no se toca: desaparecen las acciones que lo cambian y queda la de pedírselo a su autor. */
export const actionTypesFor = (version: number, managed: readonly ManagedKind[] = []): CoachActionType[] => (version >= 2 ? COACH_ACTION_TYPES : LEGACY_ACTION_TYPES).filter((type) =>
  type === 'propose_plan_change' ? version >= 3 && managed.length > 0 : !(managed.includes('nutrition') && (type === 'replace_plan_meal' || type === 'replace_plan_ingredient')));

function parameters(schema: z.ZodType): Record<string, unknown> {
  const { $schema, ...json } = z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;
  void $schema;
  return { ...json, additionalProperties: false };
}

/** Variantes para la respuesta estructurada del chat. */
export const actionVariants = (types: CoachActionType[]) => types.map((type) => {
  const [description, schema] = ACTIONS[type];
  return { description, ...parameters(z.object({ type: z.literal(type), ...schema.shape })) };
});

/** Las mismas acciones como herramientas de la llamada. */
export const actionTools = (types: CoachActionType[]) => types.map((name) => ({ type: 'function', name, description: ACTIONS[name][0], parameters: parameters(ACTIONS[name][1]) }));

function offsetMinutes(instant: number, timezone: string): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    .formatToParts(new Date(instant)).map(({ type, value }) => [type, Number(value)]));
  return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - Math.floor(instant / 60_000) * 60_000) / 60_000);
}

/** Hora local → instante. Acepta también una hora con zona explícita. */
export function localToIso(value: string, timezone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}|$)/.test(value)) return null;
  if (/T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) return Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
  const wall = Date.parse(`${value.length === 10 ? `${value}T12:00` : value.slice(0, 16).replace(' ', 'T')}:00Z`);
  if (!Number.isFinite(wall)) return null;
  try {
    const guess = wall - offsetMinutes(wall, timezone) * 60_000;
    return new Date(wall - offsetMinutes(guess, timezone) * 60_000).toISOString();
  } catch { return new Date(wall).toISOString(); }
}

export function localNow(iso: string, timezone: string): string {
  try {
    const instant = Date.parse(iso);
    const local = new Date(instant + offsetMinutes(instant, timezone) * 60_000);
    return `${local.toISOString().slice(0, 16)} ${local.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}`;
  } catch { return iso; }
}

const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const clock = (value: string) => value.length === 4 ? `0${value}` : value;
const unique = (values: number[]) => [...new Set(values)].sort();

/** Valida una acción del modelo. Devuelve null si algo no es utilizable. */
export function toCoachAction(raw: unknown, context: Pick<CoachContext, 'currentDateTime' | 'timezone'>, allowed: CoachActionType[] = COACH_ACTION_TYPES): CoachAction | null {
  const type = (raw as { type?: CoachActionType } | null)?.type;
  if (!type || !allowed.includes(type)) return null;
  const now = Date.parse(context.currentDateTime);
  // Un registro es algo que ya pasó: una fecha futura es un error de lectura.
  const past = (value: string) => { const iso = localToIso(value, context.timezone); return iso && Date.parse(iso) <= now ? iso : new Date(now).toISOString(); };
  const read = <T extends CoachActionType>(name: T) => ACTIONS[name][1].safeParse(raw).data as z.infer<(typeof ACTIONS)[T][1]> | undefined;
  const tenth = (value: number) => Math.round(value * 10) / 10;

  if (type === 'log_meal') {
    const item = read(type);
    if (!item) return null;
    return { type, replacesId: item.replacesId ?? undefined, meal: { name: item.name, mealType: item.mealType, occurredAt: past(item.occurredAt), calories: Math.round(item.calories), proteinG: tenth(item.proteinG), carbohydratesG: tenth(item.carbohydratesG), fatG: tenth(item.fatG) } };
  }
  if (type === 'log_workout') {
    const item = read(type);
    if (!item) return null;
    return { type, replacesId: item.replacesId ?? undefined, workout: { title: item.title, activityType: item.activityType, occurredAt: past(item.occurredAt), durationMinutes: Math.round(item.durationMinutes), caloriesBurned: Math.round(item.caloriesBurned), perceivedEffort: Math.round(item.perceivedEffort) } };
  }
  if (type === 'log_sleep') {
    const item = read(type);
    if (!item) return null;
    const endedAt = past(item.endedAt);
    const stated = localToIso(item.startedAt, context.timezone);
    const span = stated ? (Date.parse(endedAt) - Date.parse(stated)) / 60_000 : 0;
    const durationMinutes = Math.round(item.durationMinutes);
    return { type, sleep: {
      startedAt: stated && span >= durationMinutes - 1 && span <= 1_440 ? stated : new Date(Date.parse(endedAt) - durationMinutes * 60_000).toISOString(),
      endedAt, durationMinutes, quality: (item.quality ?? undefined) as 1 | 2 | 3 | 4 | 5 | undefined, note: item.note?.trim() || undefined,
    } };
  }
  if (type === 'log_weight') {
    const item = read(type);
    return item ? { type, weight: { weightKg: tenth(item.weightKg), recordedAt: past(item.recordedAt) } } : null;
  }
  if (type === 'delete_entry') {
    const item = read(type);
    return item ? { type, entry: { kind: item.kind, id: item.id } } : null;
  }
  if (type === 'set_reminder') {
    const item = read(type);
    const times = [...new Set(item?.times.map(clock).filter(isTime))].sort();
    if (!item || !times.length) return null;
    return { type, reminder: { id: item.id ?? undefined, kind: item.kind, title: item.title, details: item.details, times, weekdays: item.weekdays.length ? unique(item.weekdays) : [0, 1, 2, 3, 4, 5, 6] } };
  }
  if (type === 'add_goal') {
    const item = read(type);
    if (!item) return null;
    return { type, goal: { kind: item.kind, target: item.kind === 'weight' ? tenth(item.target) : Math.round(item.target), deadline: item.deadline && /^\d{4}-\d{2}-\d{2}$/.test(item.deadline) ? item.deadline : undefined } };
  }
  if (type === 'update_profile') {
    const item = read(type);
    if (!item) return null;
    const changes = Object.fromEntries(Object.entries(item).filter(([key, value]) => key !== 'type' && value !== null)) as NonNullable<CoachAction['changes']>;
    if (changes.trainingTime) changes.trainingTime = clock(changes.trainingTime);
    if (changes.trainingTime && !isTime(changes.trainingTime)) delete changes.trainingTime;
    if (changes.trainingDays) { changes.trainingDays = unique(changes.trainingDays); if (!changes.trainingDays.length) delete changes.trainingDays; }
    return Object.keys(changes).length ? { type, changes } : null;
  }
  if (type === 'replace_plan_meal') {
    const item = read(type);
    if (!item) return null;
    const { slotId, type: _type, ...option } = item as typeof item & { type?: string };
    void _type;
    return { type, change: { slotId, option: { ...option, id: `vitacoach-${Date.now()}`, calories: Math.round(option.calories), proteinG: Math.round(option.proteinG), carbohydratesG: Math.round(option.carbohydratesG), fatG: Math.round(option.fatG), prepMinutes: Math.round(option.prepMinutes), imageUrl: null } } };
  }
  if (type === 'propose_plan_change') { const item = read(type); return item ? { type, proposal: { kind: item.kind, title: item.title, detail: item.detail } } : null; }
  const item = read('replace_plan_ingredient');
  return item ? { type: 'replace_plan_ingredient', change: { slotId: item.slotId || undefined, ingredientToReplace: item.ingredientToReplace, replacementIngredient: item.replacementIngredient } } : null;
}
