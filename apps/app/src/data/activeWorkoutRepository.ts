import type { WorkoutDay, WorkoutExerciseResult, WorkoutSetResult } from '@vitamate/domain';

export interface ActiveExerciseDraft {
  reps: number;
  completedSets: WorkoutSetResult[];
  loadInput: string;
  repTimestamps: string[];
  timedSeconds: number;
}

/**
 * El tiempo se guarda como marcas de reloj, no como un contador que suma de uno
 * en uno: así sigue siendo correcto con la pantalla bloqueada o la app cerrada.
 */
export interface ActiveWorkoutState {
  version: 2;
  day: WorkoutDay;
  profileCompletedAt: string;
  startedAt: string;
  /** Última acción de la persona (serie, repetición, pausa…). */
  updatedAt: string;
  /** Segundos activos acumulados antes de `runningSince`. */
  elapsedSeconds: number;
  /** Momento en que arrancó el tramo actual; null si está en pausa. */
  runningSince: string | null;
  /** Cronómetro de un ejercicio por tiempo; los segundos previos viven en su borrador. */
  exerciseRunningSince: string | null;
  restEndsAt: string | null;
  restSeconds: number;
  /** Se pausó sola porque pasó demasiado tiempo sin actividad. */
  autoPaused: boolean;
  queue: string[];
  drafts: Record<string, ActiveExerciseDraft>;
  results: WorkoutExerciseResult[];
}

const KEY = 'vitamate.active-workout.v2';
const LEGACY_KEY = 'vitamate.active-workout.v1';
const CHANGED_EVENT = 'vitamate:workout-changed';
/** Sin tocar la sesión durante este tiempo se asume que quedó olvidada. */
export const STALE_AFTER_MS = 3 * 60 * 60 * 1000;

const secondsBetween = (from: string, to: number): number => {
  const start = Date.parse(from);
  return Number.isFinite(start) ? Math.max(0, Math.floor((to - start) / 1000)) : 0;
};

export function elapsedSecondsAt(state: ActiveWorkoutState, now = Date.now()): number {
  return state.elapsedSeconds + (state.runningSince ? secondsBetween(state.runningSince, now) : 0);
}

export function exerciseSecondsAt(state: ActiveWorkoutState, exerciseId: string, now = Date.now()): number {
  const base = state.drafts[exerciseId]?.timedSeconds ?? 0;
  return base + (state.exerciseRunningSince && state.queue[0] === exerciseId ? secondsBetween(state.exerciseRunningSince, now) : 0);
}

export function restRemainingAt(state: ActiveWorkoutState, now = Date.now()): number {
  if (!state.restEndsAt) return 0;
  return Math.max(0, Math.ceil((Date.parse(state.restEndsAt) - now) / 1000));
}

export function emptyExerciseDraft(): ActiveExerciseDraft {
  return { reps: 0, completedSets: [], loadInput: '', repTimestamps: [], timedSeconds: 0 };
}

export function pauseWorkout(state: ActiveWorkoutState, now = Date.now()): ActiveWorkoutState {
  const current = state.queue[0];
  const drafts = state.exerciseRunningSince && current
    ? { ...state.drafts, [current]: { ...(state.drafts[current] ?? emptyExerciseDraft()), timedSeconds: exerciseSecondsAt(state, current, now) } }
    : state.drafts;
  return { ...state, drafts, elapsedSeconds: elapsedSecondsAt(state, now), runningSince: null, exerciseRunningSince: null, restEndsAt: null };
}

export function resumeWorkout(state: ActiveWorkoutState, now = Date.now()): ActiveWorkoutState {
  if (state.runningSince) return state;
  const at = new Date(now).toISOString();
  return { ...state, runningSince: at, updatedAt: at, autoPaused: false };
}

/** Congela una sesión olvidada en su última actividad real, en vez de sumar horas o días. */
export function settleStaleWorkout(state: ActiveWorkoutState, now = Date.now()): ActiveWorkoutState {
  const lastActivity = Date.parse(state.updatedAt);
  if (!state.runningSince || !Number.isFinite(lastActivity) || now - lastActivity < STALE_AFTER_MS) return state;
  return { ...pauseWorkout(state, lastActivity), autoPaused: true };
}

export function createActiveWorkout(day: WorkoutDay, profileCompletedAt: string, now = Date.now()): ActiveWorkoutState {
  const at = new Date(now).toISOString();
  return { version: 2, day, profileCompletedAt, startedAt: at, updatedAt: at, elapsedSeconds: 0, runningSince: at, exerciseRunningSince: null, restEndsAt: null, restSeconds: 0, autoPaused: false, queue: day.exercises.map(({ id }) => id), drafts: {}, results: [] };
}

/** La versión 1 acumulaba el tiempo mal; se conserva el avance y se descarta su reloj. */
export function migrateLegacyWorkout(raw: string): ActiveWorkoutState | null {
  const value = JSON.parse(raw) as Partial<ActiveWorkoutState>;
  if (!value.day?.exercises?.length || !value.queue?.length || !value.profileCompletedAt) return null;
  const hasProgress = Boolean(value.results?.length) || Object.values(value.drafts ?? {}).some((draft) => draft.completedSets.length > 0 || draft.reps > 0);
  if (!hasProgress) return null;
  const now = new Date().toISOString();
  return { ...createActiveWorkout(value.day, value.profileCompletedAt), startedAt: value.startedAt ?? now, runningSince: null, autoPaused: true, queue: value.queue, drafts: value.drafts ?? {}, results: value.results ?? [] };
}

function read(): ActiveWorkoutState | null {
  try {
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      window.localStorage.removeItem(LEGACY_KEY);
      const migrated = window.localStorage.getItem(KEY) ? null : migrateLegacyWorkout(legacy);
      if (migrated) window.localStorage.setItem(KEY, JSON.stringify(migrated));
    }
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as ActiveWorkoutState;
    if (value.version !== 2 || !value.day?.exercises?.length || !value.queue?.length) return null;
    const settled = settleStaleWorkout(value);
    if (settled !== value) window.localStorage.setItem(KEY, JSON.stringify(settled));
    return settled;
  } catch {
    return null;
  }
}

const notify = () => window.dispatchEvent(new CustomEvent(CHANGED_EVENT));

export const activeWorkoutRepository = {
  load(profileCompletedAt: string): ActiveWorkoutState | null {
    const value = read();
    return value?.profileCompletedAt === profileCompletedAt ? value : null;
  },
  save(state: ActiveWorkoutState): void {
    window.localStorage.setItem(KEY, JSON.stringify(state));
    notify();
  },
  clear(): void {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(LEGACY_KEY);
    notify();
  },
  subscribe(listener: () => void): () => void {
    window.addEventListener(CHANGED_EVENT, listener);
    return () => window.removeEventListener(CHANGED_EVENT, listener);
  },
};

export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${pad(minutes)}:${pad(seconds % 60)}`;
}
