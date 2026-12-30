import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { elapsedSecondsAt, type ActiveWorkoutState } from '../data/activeWorkoutRepository';
import { notificationPermission } from './reminders';

/** Contrato con WorkoutActivityPlugin.swift (Dynamic Island, pantalla bloqueada y avisos). */
interface WorkoutActivityPlugin {
  sync(options: {
    sessionId: string;
    title: string;
    exerciseName: string;
    detail: string;
    exerciseNumber: number;
    exerciseTotal: number;
    elapsedSeconds: number;
    paused: boolean;
    restEndsAt?: number;
    restSeconds?: number;
  }): Promise<{ liveActivity: boolean }>;
  end(): Promise<void>;
}

const native = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
const plugin = registerPlugin<WorkoutActivityPlugin>('WorkoutActivity');
let lastPayload = '';

export function describeSet(state: ActiveWorkoutState): string {
  const exercise = state.day.exercises.find(({ id }) => id === state.queue[0]);
  if (!exercise) return '';
  if (exercise.targetSeconds) return 'Ejercicio por tiempo';
  const done = state.drafts[exercise.id]?.completedSets.length ?? 0;
  return `Serie ${Math.min(exercise.sets, done + 1)} de ${exercise.sets}`;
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
    title: state.day.title,
    exerciseName: exercise.name,
    detail: describeSet(state),
    exerciseNumber: Math.min(state.results.length + 1, state.day.exercises.length),
    exerciseTotal: state.day.exercises.length,
    paused: !state.runningSince,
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
