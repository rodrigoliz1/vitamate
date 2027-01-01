import type { WeightUnit, WorkoutDay, WorkoutExercise, WorkoutExerciseResult, WorkoutSetResult } from '@vitamate/domain';

export interface ActiveExerciseDraft {
  reps: number;
  completedSets: WorkoutSetResult[];
  /** Texto tal como se escribió; null mientras se use el peso sugerido. */
  loadInput: string | null;
  loadUnit?: WeightUnit;
  loadKg?: number | null;
  /** Repeticiones ajustadas para la serie actual; null usa la meta. */
  plannedReps?: number | null;
  repTimestamps: string[];
  timedSeconds: number;
}

/** Meta de cada ejercicio, calculada al empezar a partir del historial. */
export interface SetTarget { reps: number | null; loadKg: number | null }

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
  targets?: Record<string, SetTarget>;
  /** Último ejercicio cerrado, mientras se puede calificar su dificultad. */
  rateable?: string | null;
}

const KEY = 'vitamate.active-workout.v2';
const LEGACY_KEY = 'vitamate.active-workout.v1';
const CHANGED_EVENT = 'vitamate:workout-changed';
/** El estado cambió fuera de la pantalla de sesión (pantalla bloqueada). */
export const EXTERNAL_WORKOUT_EVENT = 'vitamate:workout-external';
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
  return { reps: 0, completedSets: [], loadInput: null, repTimestamps: [], timedSeconds: 0 };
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

export const DEFAULT_REST_SECONDS = 75;
export const DEFAULT_DIFFICULTY = 3;

export const currentExercise = (state: ActiveWorkoutState): WorkoutExercise | undefined => state.day.exercises.find(({ id }) => id === state.queue[0]);
export const targetFor = (state: ActiveWorkoutState, exercise: WorkoutExercise): SetTarget => state.targets?.[exercise.id] ?? { reps: exercise.targetReps ?? null, loadKg: null };

export function currentLoadKg(state: ActiveWorkoutState, exercise: WorkoutExercise): number | null {
  const draft = state.drafts[exercise.id];
  if (!draft || draft.loadInput === null) return targetFor(state, exercise).loadKg;
  if (draft.loadKg !== undefined) return draft.loadKg;
  // Sesiones abiertas con una versión anterior solo guardaban el texto, en kilos.
  const parsed = Number(draft.loadInput.replace(',', '.'));
  return draft.loadInput.trim() && Number.isFinite(parsed) ? parsed : null;
}

/** Cierra el ejercicio actual y pasa al siguiente. En el último solo guarda el resultado. */
export function closeExercise(state: ActiveWorkoutState, difficulty = DEFAULT_DIFFICULTY, now = Date.now()): ActiveWorkoutState {
  const exercise = currentExercise(state);
  if (!exercise) return state;
  const draft = state.drafts[exercise.id] ?? emptyExerciseDraft();
  const target = targetFor(state, exercise);
  const targetSeconds = exercise.targetSeconds ? exercise.targetSeconds * exercise.sets : null;
  const result: WorkoutExerciseResult = {
    exerciseId: exercise.id, exerciseSlug: exercise.slug, exerciseName: exercise.name,
    targetReps: target.reps,
    completedReps: draft.completedSets.reduce((sum, set) => sum + set.completedReps, 0),
    targetSeconds,
    completedSeconds: Math.min(exerciseSecondsAt(state, exercise.id, now), targetSeconds ?? Number.MAX_SAFE_INTEGER),
    difficulty, repTimestamps: draft.repTimestamps,
    sets: target.reps ? draft.completedSets : undefined,
    prescribedLoadKg: target.loadKg,
  };
  return { ...state, results: [...state.results, result], queue: state.queue.slice(1), exerciseRunningSince: null, rateable: exercise.id, updatedAt: new Date(now).toISOString() };
}

const startRest = (state: ActiveWorkoutState, exercise: WorkoutExercise, now: number): ActiveWorkoutState => {
  const restSeconds = exercise.restSeconds || DEFAULT_REST_SECONDS;
  return { ...state, restSeconds, restEndsAt: new Date(now + restSeconds * 1000).toISOString() };
};

/**
 * Registra una o varias series y avanza solo. Es la misma regla para el botón de
 * la app y para el de la pantalla bloqueada.
 */
export function recordSets(state: ActiveWorkoutState, { reps, count = 1, now = Date.now() }: { reps?: number; count?: number; now?: number } = {}): ActiveWorkoutState {
  const exercise = currentExercise(state);
  if (!exercise) return state;
  const target = targetFor(state, exercise);
  const draft = state.drafts[exercise.id] ?? emptyExerciseDraft();
  const done = draft.completedSets.length;
  if (!target.reps || done >= exercise.sets) return state;
  const targetReps = target.reps;
  const loadKg = currentLoadKg(state, exercise);
  const completedReps = reps ?? draft.plannedReps ?? targetReps;
  const added = Array.from({ length: Math.min(count, exercise.sets - done) }, (_, index): WorkoutSetResult => ({ setNumber: done + index + 1, targetReps, completedReps, loadKg }));
  const updated: ActiveWorkoutState = {
    ...resumeWorkout(state, now),
    updatedAt: new Date(now).toISOString(),
    rateable: null,
    drafts: { ...state.drafts, [exercise.id]: { ...draft, reps: 0, plannedReps: null, completedSets: [...draft.completedSets, ...added] } },
  };
  if (done + added.length < exercise.sets) return startRest(updated, exercise, now);
  // El último ejercicio espera a que la persona confirme el cierre de la sesión.
  if (state.queue.length < 2) return { ...updated, restEndsAt: null };
  return startRest(closeExercise(updated, DEFAULT_DIFFICULTY, now), exercise, now);
}

export function rateLastExercise(state: ActiveWorkoutState, difficulty: number): ActiveWorkoutState {
  return { ...state, rateable: null, results: state.results.map((result, index) => index === state.results.length - 1 ? { ...result, difficulty } : result) };
}

/** Todas las series del último ejercicio están hechas y solo falta guardar. */
export function readyToFinish(state: ActiveWorkoutState): boolean {
  const exercise = currentExercise(state);
  return Boolean(exercise && state.queue.length === 1 && targetFor(state, exercise).reps && (state.drafts[exercise.id]?.completedSets.length ?? 0) >= exercise.sets);
}

export function createActiveWorkout(day: WorkoutDay, profileCompletedAt: string, now = Date.now(), targets?: Record<string, SetTarget>): ActiveWorkoutState {
  const at = new Date(now).toISOString();
  return { version: 2, day, profileCompletedAt, startedAt: at, updatedAt: at, elapsedSeconds: 0, runningSince: at, exerciseRunningSince: null, restEndsAt: null, restSeconds: 0, autoPaused: false, queue: day.exercises.map(({ id }) => id), drafts: {}, results: [], targets };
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

/** Sin espacio en el teléfono, el entrenamiento en curso vive aquí hasta cerrar la app. */
let unsaved: string | null = null;
function write(state: ActiveWorkoutState): void {
  const text = JSON.stringify(state);
  try { window.localStorage.setItem(KEY, text); unsaved = null; } catch { unsaved = text; }
}

function read(): ActiveWorkoutState | null {
  try {
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      window.localStorage.removeItem(LEGACY_KEY);
      const migrated = window.localStorage.getItem(KEY) ? null : migrateLegacyWorkout(legacy);
      if (migrated) write(migrated);
    }
    const raw = unsaved ?? window.localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as ActiveWorkoutState;
    if (value.version !== 2 || !value.day?.exercises?.length || !value.queue?.length) return null;
    const settled = settleStaleWorkout(value);
    if (settled !== value) write(settled);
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
  isOpen(): boolean {
    return Boolean(read()?.runningSince);
  },
  save(state: ActiveWorkoutState): void {
    write(state);
    notify();
  },
  clear(): void {
    unsaved = null;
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
