import { createHash } from 'node:crypto';
import { z } from 'zod';
import { requireSupabase } from '../services/supabase.js';
import { calculateEnergyExpenditure } from '../services/energyExpenditure.js';
import { userMetrics } from '../services/userMetrics.js';
import { recalculateMealFromSources } from '../services/coachDeterministic.js';
import { estimatorFor } from '../services/mealEstimator.js';

const mealPayload = z.object({
  name: z.string().trim().min(1).max(180),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  occurredAt: z.string().datetime(),
  calories: z.number().finite().min(0).max(10_000),
  proteinG: z.number().finite().min(0).max(1_000),
  carbohydratesG: z.number().finite().min(0).max(1_000),
  fatG: z.number().finite().min(0).max(1_000),
  components: z.array(z.object({
    name: z.string().min(1).max(160),
    amount: z.number().finite().positive(),
    unit: z.string().min(1).max(30),
    grams: z.number().finite().positive().nullable(),
    source: z.enum(['vitamate', 'usda', 'open_food_facts', 'user', 'estimate']),
    sourceId: z.string().max(160).nullable(),
    confidence: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  })).max(20).default([]),
  confidence: z.enum(['HIGH', 'MEDIUM', 'LOW']).default('LOW'),
  dataSource: z.string().max(80).default('user_confirmed'),
  sourceReference: z.string().max(240).nullable().default(null),
  estimationNote: z.string().max(500).nullable().default(null),
  entrySource: z.enum(['chat', 'photo']).default('chat'),
});

const workoutPayload = z.object({
  title: z.string().trim().min(1).max(180),
  activityType: z.enum(['strength', 'cardio', 'mobility', 'sport', 'other']),
  occurredAt: z.string().datetime(),
  durationMinutes: z.number().finite().int().min(1).max(1_440),
  perceivedEffort: z.number().finite().int().min(1).max(10),
});

const sleepPayload = z.object({
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  durationMinutes: z.number().finite().int().min(1).max(1_440),
  quality: z.number().int().min(1).max(5).optional(),
  note: z.string().max(500).optional(),
}).refine((value) => Date.parse(value.endedAt) > Date.parse(value.startedAt), 'El fin del sueño debe ser posterior al inicio.');

const weightPayload = z.object({ weightKg: z.number().finite().min(20).max(500), recordedAt: z.string().datetime() });

export const coachActionInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('log_meal'), meal: mealPayload }),
  z.object({ type: z.literal('log_workout'), workout: workoutPayload }),
  z.object({ type: z.literal('log_sleep'), sleep: sleepPayload }),
  z.object({ type: z.literal('log_weight'), weight: weightPayload }),
]);

export type PersistableCoachAction = z.infer<typeof coachActionInputSchema>;
export type CoachActionSource = 'TEXT' | 'CALL';

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export async function executeCoachAction(input: {
  userId: string;
  action: PersistableCoachAction;
  source: CoachActionSource;
  sourceMessageId?: string;
  sourceCallTurnId?: string;
  callId?: string;
  /** El mensaje de un chat temporal no existe en la base: sólo sirve para no repetir la operación. */
  temporary?: boolean;
}): Promise<{ intent: string; entityType: string; entityId: string; idempotentReplay: boolean; record: Record<string, unknown> }> {
  const reference = input.source === 'TEXT' ? input.sourceMessageId : `${input.callId}:${input.sourceCallTurnId}`;
  if (!reference) throw Object.assign(new Error('Falta la referencia idempotente de la operación.'), { statusCode: 422, code: 'OPERATION_REFERENCE_REQUIRED' });
  const operationHash = createHash('sha256').update(stableJson({ userId: input.userId, reference, action: input.action })).digest('hex');
  let action: { intent: string; payload: Record<string, unknown> };
  if (input.action.type === 'log_meal') {
    let meal = input.action.meal;
    // Lo que el usuario corrigió a mano manda. Sólo se recalcula lo que llega sin
    // desglose (por ejemplo, desde una llamada).
    if (!meal.components.length && meal.dataSource !== 'user_override') {
      const sourced = await recalculateMealFromSources({
        description: meal.name,
        mealType: meal.mealType,
        occurredAt: meal.occurredAt,
        timezone: 'UTC',
        locale: 'es-MX',
        estimator: estimatorFor(input.userId),
      });
      if (sourced) meal = mealPayload.parse({ ...sourced, entrySource: meal.entrySource });
      else if (meal.calories <= 0) {
        throw Object.assign(new Error('No pude calcular esta comida. Escribe las calorías o describe mejor la porción.'), {
          statusCode: 422,
          code: 'NUTRITION_NOT_RESOLVED',
        });
      }
    }
    action = { intent: 'LOG_FOOD', payload: meal };
  } else if (input.action.type === 'log_sleep') {
    action = { intent: 'LOG_SLEEP', payload: input.action.sleep };
  } else if (input.action.type === 'log_weight') {
    action = { intent: 'LOG_WEIGHT', payload: input.action.weight };
  } else {
    const metrics = await userMetrics.get(input.userId);
    const energy = calculateEnergyExpenditure({
      title: input.action.workout.title,
      activityType: input.action.workout.activityType,
      durationMinutes: input.action.workout.durationMinutes,
      weightKg: metrics.weightKg,
    });
    action = {
      intent: 'LOG_WORKOUT',
      payload: {
        ...input.action.workout,
        startedAt: new Date(Date.parse(input.action.workout.occurredAt) - input.action.workout.durationMinutes * 60_000).toISOString(),
        activeCalories: energy.activeCalories,
        totalCalories: energy.totalCalories,
        energyMethod: energy.method,
        metValue: energy.metValue,
        feedback: `${energy.activeCalories} kcal activas estimadas por MET (${energy.metValue}) con ${metrics.weightKg} kg.`,
      },
    };
  }
  const db = requireSupabase();
  const { data, error } = await db.rpc('execute_coach_action', {
    p_user_id: input.userId,
    p_operation_hash: operationHash,
    p_source: input.source,
    p_source_message_id: input.temporary ? null : input.sourceMessageId ?? null,
    p_source_call_turn_id: input.sourceCallTurnId ?? null,
    p_call_id: input.callId ?? null,
    p_action: action,
  });
  if (error) throw error;
  const result = data as { intent: string; entityType: string; entityId: string; idempotentReplay: boolean };
  const table = result.entityType === 'meal' ? 'meal_entries' : result.entityType === 'workout' ? 'workout_sessions' : result.entityType === 'sleep' ? 'sleep_entries' : 'weight_entries';
  const { data: record, error: readError } = await db.from(table).select('*').eq('id', result.entityId).eq('user_id', input.userId).single();
  if (readError) throw readError;
  return { ...result, record: record as Record<string, unknown> };
}
