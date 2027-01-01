import { t } from '@vitamate/domain';
import { useEffect, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { barbell, chevronUp, pause } from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { activeWorkoutRepository, elapsedSecondsAt, formatClock, restRemainingAt, type ActiveWorkoutState } from '../data/activeWorkoutRepository';
import { applyRemoteSets, describeSet, syncWorkoutActivity } from '../services/workoutActivity';

/** Acceso a la sesión abierta desde cualquier pestaña; también mantiene al día la Dynamic Island. */
export function ActiveWorkoutBar({ profileCompletedAt }: { profileCompletedAt: string }) {
  const history = useHistory();
  const [workout, setWorkout] = useState<ActiveWorkoutState | null>(() => activeWorkoutRepository.load(profileCompletedAt));
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const refresh = () => {
      const current = activeWorkoutRepository.load(profileCompletedAt);
      setWorkout(current);
      setNow(Date.now());
      void syncWorkoutActivity(current);
    };
    // Primero se recuperan las series marcadas en la pantalla bloqueada; si no,
    // la app le devolvería a iOS un estado anterior.
    const resume = () => void applyRemoteSets(profileCompletedAt).finally(refresh);
    resume();
    window.addEventListener('vitamate:native-resume', resume);
    window.addEventListener('vitamate:watch', resume);
    const unsubscribe = activeWorkoutRepository.subscribe(refresh);
    return () => { window.removeEventListener('vitamate:native-resume', resume); window.removeEventListener('vitamate:watch', resume); unsubscribe(); };
  }, [profileCompletedAt]);

  const running = Boolean(workout?.runningSince);
  useEffect(() => {
    if (!running) return undefined;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [running]);

  const visible = Boolean(workout);
  useEffect(() => {
    document.documentElement.classList.toggle('has-active-workout', visible);
    return () => document.documentElement.classList.remove('has-active-workout');
  }, [visible]);

  if (!workout) return null;
  const exercise = workout.day.exercises.find(({ id }) => id === workout.queue[0]);
  const rest = restRemainingAt(workout, now);
  return <button type="button" className="active-workout-bar" onClick={() => history.push('/entrenar?sesion=1')} aria-label="Volver al entrenamiento en curso">
    <span className="active-workout-bar__icon"><IonIcon icon={running ? barbell : pause} /></span>
    <span className="active-workout-bar__text"><strong>{exercise?.name ?? workout.day.title}</strong><small>{!running ? 'En pausa' : rest > 0 ? t`Descanso ${formatClock(rest)}` : describeSet(workout)}</small></span>
    <b>{formatClock(elapsedSecondsAt(workout, now))}</b>
    <IonIcon icon={chevronUp} />
  </button>;
}
