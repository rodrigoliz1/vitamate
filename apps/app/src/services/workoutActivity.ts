import { t, translate, uiLanguage } from '@vitamate/domain';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { activeWorkoutRepository, currentExercise, elapsedSecondsAt, EXTERNAL_WORKOUT_EVENT, readyToFinish, recordSets, targetFor, type ActiveWorkoutState } from '../data/activeWorkoutRepository';
import { notificationPermission } from './reminders';

interface RemoteStep { exerciseName: string; detail: string; exerciseNumber: number; restSeconds: number; actionLabel?: string }

/** Contrato con WorkoutActivityPlugin.swift (Dynamic Island, pantalla bloqueada y avisos). */
interface WorkoutActivityPlugin {
  sync(options: {
    sessionId: string;
    title: string;
    language: 'es' | 'en';
    exerciseName: string;
    detail: string;
    exerciseNumber: number;
    exerciseTotal: number;
    elapsedSeconds: number;
    paused: boolean;
    restEndsAt?: number;
    restSeconds?: number;
    actionLabel?: string;
    steps: RemoteStep[];
  }): Promise<{ liveActivity: boolean }>;
  drainSets(): Promise<{ completedAt: number[] }>;
  end(): Promise<void>;
}

const native = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
const plugin = registerPlugin<WorkoutActivityPlugin>('WorkoutActivity');
let lastPayload = '';

export function describeSet(state: ActiveWorkoutState): string {
  const exercise = state.day.exercises.find(({ id }) => id === state.queue[0]);
  if (!exercise) return '';
  if (readyToFinish(state)) return translate('Abre VITAMATE para guardar');
  if (exercise.targetSeconds) return translate('Ejercicio por tiempo');
  const done = state.drafts[exercise.id]?.completedSets.length ?? 0;
  return t`Serie ${Math.min(exercise.sets, done + 1)} de ${exercise.sets}`;
}

/** Texto del botón externo; sin texto cuando hay que abrir la app. */
function actionLabel(state: ActiveWorkoutState): string | undefined {
  const exercise = currentExercise(state);
  if (!exercise || readyToFinish(state)) return undefined;
  const reps = state.drafts[exercise.id]?.plannedReps ?? targetFor(state, exercise).reps;
  return reps ? t`Hice ${reps} ${reps === 1 ? 'repetición' : 'repeticiones'}` : undefined;
}

/** Recorre lo que falta con las mismas reglas de la app, para que iOS avance solo. */
function remainingSteps(state: ActiveWorkoutState): RemoteStep[] {
  const steps: RemoteStep[] = [];
  let current = state;
  while (actionLabel(current) && steps.length < 60) {
    current = recordSets(current);
    steps.push({
      exerciseName: translate(currentExercise(current)?.name ?? ''),
      detail: describeSet(current),
      exerciseNumber: Math.min(current.results.length + 1, current.day.exercises.length),
      restSeconds: current.restEndsAt ? current.restSeconds : 0,
      actionLabel: actionLabel(current),
    });
  }
  return steps;
}

/** Aplica al entrenamiento guardado las series marcadas con la app atrás. */
export async function applyRemoteSets(profileCompletedAt: string): Promise<void> {
  if (!native) return;
  const { completedAt } = await plugin.drainSets().catch(() => ({ completedAt: [] as number[] }));
  const state = completedAt.length ? activeWorkoutRepository.load(profileCompletedAt) : null;
  if (!state) return;
  activeWorkoutRepository.save(completedAt.reduce((current, now) => recordSets(current, { now }), state));
  window.dispatchEvent(new CustomEvent(EXTERNAL_WORKOUT_EVENT));
}

/** Refleja la sesión en iOS. Es idempotente: solo cruza al lado nativo si algo cambió. */
export async function syncWorkoutActivity(state: ActiveWorkoutState | null): Promise<void> {
  if (!native) return;
  const exercise = state?.day.exercises.find(({ id }) => id === state.queue[0]);
  if (!state || !exercise) {
    lastPayload = '';
    await plugin.end().catch(() => undefined);
    return;
  }
  const restEnds = state.restEndsAt ? Date.parse(state.restEndsAt) : 0;
  const base = {
    sessionId: state.startedAt,
    title: translate(state.day.title),
    language: uiLanguage(),
    exerciseName: translate(exercise.name),
    detail: describeSet(state),
    exerciseNumber: Math.min(state.results.length + 1, state.day.exercises.length),
    exerciseTotal: state.day.exercises.length,
    paused: !state.runningSince,
    actionLabel: actionLabel(state),
    steps: remainingSteps(state),
    ...(restEnds > Date.now() ? { restEndsAt: restEnds, restSeconds: state.restSeconds } : {}),
  };
  const fingerprint = JSON.stringify([base, state.runningSince, state.elapsedSeconds]);
  if (fingerprint === lastPayload) return;
  lastPayload = fingerprint;
  await plugin.sync({ ...base, elapsedSeconds: elapsedSecondsAt(state) }).catch(() => { lastPayload = ''; });
}

/** Se pide al iniciar un entrenamiento, que es cuando el aviso tiene sentido. */
export async function requestWorkoutNotifications(): Promise<void> {
  if (native && await notificationPermission() === 'prompt') await notificationPermission(true);
}

export const workoutHaptics = {
  tap: () => { if (native) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined); },
  set: () => { if (native) void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => undefined); },
  done: () => { if (native) void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined); },
};
