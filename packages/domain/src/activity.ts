import { ACTIVITY_MULTIPLIERS, restingEnergyKcal, type NutritionTarget, type UserProfile, type WorkoutSession } from './index.js';

/** Actividad registrada fuera de VITAMATE: Apple Watch, Strava, una máquina, etc. */
export interface HealthWorkout {
  id: string;
  title: string;
  activityType: NonNullable<WorkoutSession['activityType']>;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  caloriesBurned?: number;
}

const MIN_TRAINING_MINUTES = 10;

/** Las caminatas y registros muy cortos de Salud cuentan como movimiento, no como sesión del plan. */
export function isTrainingSession(session: WorkoutSession): boolean {
  return session.source !== 'apple_health' || (session.activityType !== 'other' && session.durationMinutes >= MIN_TRAINING_MINUTES);
}

const range = (session: WorkoutSession): [number, number] => {
  const end = Date.parse(session.completedAt);
  return [session.startedAt ? Date.parse(session.startedAt) : end - session.durationMinutes * 60_000, end];
};

function overlaps([startA, endA]: [number, number], [startB, endB]: [number, number]): boolean {
  const shared = Math.min(endA, endB) - Math.max(startA, startB);
  return shared > 0 && shared >= Math.min(endA - startA, endB - startB) * 0.5;
}

/**
 * Integra lo que Salud reporta sin contar nada dos veces: si coincide en horario
 * con una sesión propia, solo le aporta las calorías medidas.
 * Devuelve el mismo arreglo cuando no hay cambios.
 */
export function mergeHealthWorkouts(sessions: WorkoutSession[], workouts: HealthWorkout[]): WorkoutSession[] {
  let result = sessions;
  for (const workout of [...workouts].sort((a, b) => Number(Boolean(b.caloriesBurned)) - Number(Boolean(a.caloriesBurned)))) {
    const span: [number, number] = [Date.parse(workout.startedAt), Date.parse(workout.endedAt)];
    if (!(span[1] > span[0]) || workout.durationMinutes < 1) continue;
    const match = result.find((session) => session.id === workout.id || session.healthId === workout.id) ?? result.find((session) => overlaps(range(session), span));
    if (match) {
      const own = match.source !== 'apple_health';
      const isSame = match.id === workout.id || match.healthId === workout.id;
      // Otra app reportó la misma actividad: la primera ya la cubre.
      if (!own && !isSame) continue;
      if (own && match.healthId && !isSame) continue;
      const calories = workout.caloriesBurned ?? match.caloriesBurned;
      if (match.caloriesBurned === calories && (!own || match.healthId === workout.id)) continue;
      result = result.map((session) => session === match ? { ...session, caloriesBurned: calories, ...(own ? { healthId: workout.id } : {}) } : session);
      continue;
    }
    result = [...result, {
      id: workout.id,
      workoutDayId: 'apple_health',
      workoutTitle: workout.title,
      startedAt: workout.startedAt,
      completedAt: workout.endedAt,
      durationMinutes: workout.durationMinutes,
      perceivedEffort: 5,
      source: 'apple_health',
      activityType: workout.activityType,
      ...(workout.caloriesBurned === undefined ? {} : { caloriesBurned: workout.caloriesBurned }),
      requirementCreditMinutes: workout.durationMinutes,
    }];
  }
  return result === sessions ? sessions : [...result].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

/**
 * Margen extra de comida por moverse más de lo que el plan ya supone. El plan
 * incluye la actividad declarada, así que sumar todo lo quemado la contaría dos
 * veces: solo cuenta el excedente, y la mitad, porque los relojes sobreestiman.
 */
export function movementAllowance(profile: UserProfile, target: NutritionTarget | null, activeCalories: number | undefined): number {
  if (!activeCalories || target?.status !== 'calculated' || !target.calories || profile.safetyFlags.length) return 0;
  const resting = restingEnergyKcal(profile);
  const total = resting * ACTIVITY_MULTIPLIERS[profile.activityLevel];
  const alreadyCounted = total * 0.9 - resting; // 10 % del gasto es la digestión.
  const extra = activeCalories - alreadyCounted;
  return extra < 100 ? 0 : Math.min(500, Math.round(extra / 20) * 10);
}
