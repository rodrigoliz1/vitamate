import { isTrainingSession } from '../activity.js';
import { sessionsThisWeek, type WorkoutDay, type WorkoutSession } from '../index.js';
import { totalVolumeKg } from './progress.js';

/** El mismo día en gimnasio o en casa cuenta igual: `gym-lower-a` y `home-lower-a`. */
export const trainingDayKey = (id: string): string => id.replace(/^(gym|home)-/, '');

export interface TrainingWeek {
  pending: WorkoutDay[];
  done: Array<{ day: WorkoutDay; session: WorkoutSession }>;
  /** Todos los entrenamientos del plan de esta semana están hechos. */
  complete: boolean;
  /** Momento en que se cerró la semana. */
  completedAt: string | null;
  totals: { sessions: number; minutes: number; calories: number; volumeKg: number };
}

/**
 * Qué falta entrenar de lunes a domingo. Se deduce de las sesiones guardadas, así que
 * borrar una la regresa a la lista y el lunes empieza limpia sin guardar nada más.
 */
export function trainingWeek(days: readonly WorkoutDay[], sessions: WorkoutSession[], now = new Date()): TrainingWeek {
  const week = sessionsThisWeek(sessions, now).filter(isTrainingSession).sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  const keys = new Set(days.map(({ id }) => trainingDayKey(id)));
  const matched = new Map<string, WorkoutSession>();
  const loose: WorkoutSession[] = [];
  for (const session of week) {
    const key = trainingDayKey(session.workoutDayId);
    if (keys.has(key)) { if (!matched.has(key)) matched.set(key, session); }
    // Una sesión guiada de otro reparto (cambió sus días a media semana) también vale. Lo que llega de Salud no se adivina.
    else if (session.source !== 'manual' && session.source !== 'apple_health') loose.push(session);
  }
  // En un programa de tu entrenador, asignado no es hecho: sólo cuenta la sesión de ese día.
  for (const session of days.some(({ id }) => id.startsWith('pro-')) ? [] : loose) {
    const next = days.find(({ id }) => !matched.has(trainingDayKey(id)));
    if (next) matched.set(trainingDayKey(next.id), session);
  }
  const done = days.flatMap((day) => { const session = matched.get(trainingDayKey(day.id)); return session ? [{ day, session }] : []; }).sort((a, b) => a.session.completedAt.localeCompare(b.session.completedAt));
  const pending = days.filter(({ id }) => !matched.has(trainingDayKey(id)));
  const complete = days.length > 0 && !pending.length;
  return {
    pending, done, complete, completedAt: complete ? done.at(-1)!.session.completedAt : null,
    totals: {
      sessions: week.length,
      minutes: week.reduce((sum, { durationMinutes }) => sum + durationMinutes, 0),
      calories: week.reduce((sum, { caloriesBurned }) => sum + (caloriesBurned ?? 0), 0),
      volumeKg: totalVolumeKg(week),
    },
  };
}

const WEEK_MESSAGES = [
  'Cumpliste todo lo que te propusiste. Eso es lo que construye resultados.',
  'Hiciste espacio para ti toda la semana. Tu constancia se nota.',
  'Ni una sesión se quedó pendiente. Hoy toca descansar con orgullo.',
  'Una semana entera a tu ritmo, de principio a fin. Bien hecho.',
  'Dijiste que lo harías y lo hiciste. Recupérate bien para la que sigue.',
];
/** La misma frase toda la semana, distinta a la siguiente. */
export const weekMessage = (weekKey: string): string => WEEK_MESSAGES[Math.floor(Date.parse(`${weekKey}T12:00:00Z`) / 604_800_000) % WEEK_MESSAGES.length];
