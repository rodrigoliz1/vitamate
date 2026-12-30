import { Component, useCallback, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { IonActionSheet, IonAlert, IonButton, IonIcon } from '@ionic/react';
import { add, checkmark, checkmarkCircle, chevronDown, ellipsisHorizontal, flagOutline, pause, play, playSkipForward, remove, swapHorizontalOutline, trashOutline } from 'ionicons/icons';
import { buildWorkoutFeedback, getProgressivePrescription, type UserProfile, type WorkoutDay, type WorkoutExercise, type WorkoutExerciseResult, type WorkoutSession, type WorkoutSetResult } from '@vitamate/domain';
import { createActiveWorkout, elapsedSecondsAt, emptyExerciseDraft, exerciseSecondsAt, formatClock, pauseWorkout, restRemainingAt, resumeWorkout, settleStaleWorkout, type ActiveExerciseDraft, type ActiveWorkoutState } from '../data/activeWorkoutRepository';
import { workoutHaptics } from '../services/workoutActivity';
import { ExerciseGuide } from './ExerciseGuide';

interface Props {
  day: WorkoutDay;
  profile: UserProfile;
  history: WorkoutSession[];
  initialState?: ActiveWorkoutState | null;
  onProgress(state: ActiveWorkoutState): void;
  onExit(): void;
  onDiscard(): void;
  onFinish(startedAt: string, durationMinutes: number, results: WorkoutExerciseResult[]): void;
}

interface Summary { minutes: number; results: WorkoutExerciseResult[]; feedback: string }

const DIFFICULTY = ['Muy fácil', 'Fácil', 'Adecuado', 'Difícil', 'Muy difícil'];
const DEFAULT_REST_SECONDS = 75;

export class GuidedWorkoutBoundary extends Component<{ children: ReactNode; onExit(): void }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Guided workout render failed', error, info); }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="guided-workout guided-workout--summary"><h1>No pudimos abrir la sesión</h1><p>Tu avance sigue guardado. Vuelve al plan e inténtalo de nuevo.</p><IonButton className="primary-button" onClick={this.props.onExit}>Volver a mi plan</IonButton></div>;
  }
}

/** Repinta una vez por segundo; el valor siempre sale del reloj, nunca de contar repintados. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const interval = active ? window.setInterval(tick, 1000) : undefined;
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('vitamate:native-resume', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('vitamate:native-resume', tick);
    };
  }, [active]);
  return now;
}

export function GuidedWorkout({ day, profile, history, initialState, onProgress, onExit, onDiscard, onFinish }: Props) {
  const [state, setState] = useState<ActiveWorkoutState>(() => initialState?.day.id === day.id ? initialState : createActiveWorkout(day, profile.completedAt));
  const [rating, setRating] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [notice, setNotice] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirming, setConfirming] = useState<'finish' | 'discard' | null>(null);
  const restAnnounced = useRef<string | null>(null);
  const now = useNow(!summary);

  useEffect(() => { if (state.queue.length) onProgress(state); }, [state, onProgress]);

  useEffect(() => {
    const settle = () => setState((current) => settleStaleWorkout(current));
    window.addEventListener('vitamate:native-resume', settle);
    return () => window.removeEventListener('vitamate:native-resume', settle);
  }, []);

  const change = useCallback((recipe: (current: ActiveWorkoutState) => ActiveWorkoutState) => {
    setState((current) => ({ ...recipe(current), updatedAt: new Date().toISOString() }));
  }, []);

  const exercise = day.exercises.find(({ id }) => id === state.queue[0]);
  const running = Boolean(state.runningSince);
  const elapsed = elapsedSecondsAt(state, now);
  const rest = restRemainingAt(state, now);

  useEffect(() => {
    if (!state.restEndsAt || rest > 0 || restAnnounced.current === state.restEndsAt) return;
    restAnnounced.current = state.restEndsAt;
    if (Date.now() - Date.parse(state.restEndsAt) < 3000) workoutHaptics.done();
    setState((current) => ({ ...current, restEndsAt: null }));
  }, [rest, state.restEndsAt]);

  const finish = (results: WorkoutExerciseResult[]) => {
    const minutes = Math.max(1, Math.round(elapsedSecondsAt(state) / 60));
    setSummary({ minutes, results, feedback: buildWorkoutFeedback(profile, history, results, minutes) });
    setRating(false);
    workoutHaptics.done();
    onFinish(state.startedAt, minutes, results);
  };

  if (summary) return <div className="guided-workout guided-workout--summary">
    <div className="workout-complete-icon"><IonIcon icon={checkmarkCircle} /></div>
    <h1>¡Listo, {profile.preferredName}!</h1>
    <p className="summary-title">{day.title}</p>
    <div className="completion-stats">
      <div><strong>{summary.minutes}</strong><span>minutos</span></div>
      <div><strong>{summary.results.length}</strong><span>{summary.results.length === 1 ? 'ejercicio' : 'ejercicios'}</span></div>
      <div><strong>{summary.results.reduce((sum, item) => sum + item.completedReps, 0)}</strong><span>repeticiones</span></div>
    </div>
    <section className="feedback-card"><h2>Para tu próxima sesión</h2><p>{summary.feedback}</p></section>
    <IonButton className="primary-button" expand="block" onClick={onExit}>Volver a mi plan</IonButton>
  </div>;

  if (!exercise) return <div className="guided-workout guided-workout--summary"><h1>Este entrenamiento ya no tiene ejercicios pendientes</h1><IonButton className="primary-button" onClick={onDiscard}>Volver a mi plan</IonButton></div>;

  const draft = state.drafts[exercise.id] ?? emptyExerciseDraft();
  const prescription = getProgressivePrescription(exercise, history);
  const suggestedLoad = prescription.suggestedLoadKg ?? prescription.previousLoadKg;
  const loadInput = state.drafts[exercise.id] ? draft.loadInput : suggestedLoad?.toString() ?? '';
  const targetReps = exercise.targetReps ? prescription.targetRepsPerSet : null;
  const targetSeconds = exercise.targetSeconds ? exercise.targetSeconds * exercise.sets : null;
  const setNumber = Math.min(exercise.sets, draft.completedSets.length + 1);
  const setsDone = draft.completedSets.length >= exercise.sets;
  const timed = Math.min(exerciseSecondsAt(state, exercise.id, now), targetSeconds ?? Number.MAX_SAFE_INTEGER);
  const exerciseShare = targetReps ? Math.min(1, (draft.completedSets.length + draft.reps / targetReps) / exercise.sets) : targetSeconds ? timed / targetSeconds : 0;
  const next = day.exercises.find(({ id }) => id === state.queue[1]);

  const withDraft = (current: ActiveWorkoutState, recipe: (value: ActiveExerciseDraft) => ActiveExerciseDraft): ActiveWorkoutState => ({
    ...current,
    drafts: { ...current.drafts, [exercise.id]: recipe(current.drafts[exercise.id] ?? { ...emptyExerciseDraft(), loadInput }) },
  });
  const restAfter = (current: ActiveWorkoutState): ActiveWorkoutState => {
    const restSeconds = exercise.restSeconds || DEFAULT_REST_SECONDS;
    return { ...current, restSeconds, restEndsAt: new Date(Date.now() + restSeconds * 1000).toISOString() };
  };

  const completeSet = (completedReps: number) => {
    if (!targetReps || setsDone) return;
    const load = Number(loadInput.replace(',', '.'));
    const result: WorkoutSetResult = { setNumber, targetReps, completedReps, loadKg: loadInput.trim() && Number.isFinite(load) && load >= 0 ? load : null };
    const last = setNumber >= exercise.sets;
    change((current) => {
      const updated = withDraft(resumeWorkout(current), (value) => ({ ...value, reps: 0, completedSets: [...value.completedSets, result] }));
      return last && current.queue.length < 2 ? { ...updated, restEndsAt: null } : restAfter(updated);
    });
    setNotice('');
    workoutHaptics.set();
    if (last) setRating(true);
  };

  const addRep = () => {
    if (!targetReps || setsDone) return;
    if (draft.reps + 1 >= targetReps) return completeSet(targetReps);
    workoutHaptics.tap();
    change((current) => withDraft({ ...resumeWorkout(current), restEndsAt: null }, (value) => ({ ...value, reps: value.reps + 1, repTimestamps: [...value.repTimestamps, new Date().toISOString()] })));
  };
  const removeRep = () => {
    workoutHaptics.tap();
    change((current) => withDraft(current, (value) => ({ ...value, reps: Math.max(0, value.reps - 1), repTimestamps: value.repTimestamps.slice(0, -1) })));
  };

  const stopExerciseTimer = (current: ActiveWorkoutState): ActiveWorkoutState => {
    if (!current.exerciseRunningSince) return current;
    const seconds = Math.min(exerciseSecondsAt(current, exercise.id), targetSeconds ?? Number.MAX_SAFE_INTEGER);
    return { ...withDraft(current, (value) => ({ ...value, timedSeconds: seconds })), exerciseRunningSince: null };
  };
  const toggleExerciseTimer = () => {
    workoutHaptics.tap();
    change((current) => current.exerciseRunningSince ? stopExerciseTimer(current) : { ...resumeWorkout(current), exerciseRunningSince: new Date().toISOString(), restEndsAt: null });
  };
  const endTimedExercise = () => { change(stopExerciseTimer); setRating(true); };

  const postpone = () => {
    if (state.queue.length < 2) return;
    setNotice(`${exercise.name} quedó al final.`);
    setRating(false);
    change((current) => { const stopped = stopExerciseTimer(current); return { ...stopped, queue: [...stopped.queue.slice(1), stopped.queue[0]], restEndsAt: null }; });
  };

  const resultFor = (difficulty: number): WorkoutExerciseResult => ({
    exerciseId: exercise.id, exerciseSlug: exercise.slug, exerciseName: exercise.name, targetReps,
    completedReps: draft.completedSets.reduce((sum, set) => sum + set.completedReps, 0),
    targetSeconds, completedSeconds: timed, difficulty, repTimestamps: draft.repTimestamps,
    sets: targetReps ? draft.completedSets : undefined, prescribedLoadKg: prescription.suggestedLoadKg,
  });

  const rate = (difficulty: number) => {
    const results = [...state.results, resultFor(difficulty)];
    if (state.queue.length < 2) return finish(results);
    workoutHaptics.tap();
    setRating(false); setNotice('');
    change((current) => ({ ...current, results, queue: current.queue.slice(1), exerciseRunningSince: null }));
  };

  const partial = draft.completedSets.length > 0 || timed > 0;
  const finishedCount = state.results.length + (partial ? 1 : 0);

  return <div className="guided-workout">
    <header className="guided-header">
      <button type="button" className="guided-round" onClick={onExit} aria-label="Minimizar y conservar la sesión"><IonIcon icon={chevronDown} /></button>
      <button type="button" className={`guided-clock${running ? '' : ' is-paused'}`} onClick={() => { workoutHaptics.tap(); change((current) => current.runningSince ? pauseWorkout(current) : resumeWorkout(current)); }} aria-label={running ? 'Pausar entrenamiento' : 'Reanudar entrenamiento'}>
        <IonIcon icon={running ? pause : play} /><strong>{formatClock(elapsed)}</strong>
      </button>
      <button type="button" className="guided-round" onClick={() => setMenuOpen(true)} aria-label="Más opciones"><IonIcon icon={ellipsisHorizontal} /></button>
    </header>
    <div className="guided-segments" role="img" aria-label={`Ejercicio ${state.results.length + 1} de ${day.exercises.length}`}>
      {day.exercises.map((item, index) => <i key={item.id}><span style={{ transform: `scaleX(${index < state.results.length ? 1 : index === state.results.length ? exerciseShare : 0})` }} /></i>)}
    </div>
    <main>
      {!running && <p className="guided-notice guided-notice--paused">{state.autoPaused ? 'La pausamos porque llevabas mucho sin registrar nada. Toca el reloj para seguir.' : 'En pausa. Toca el reloj para seguir.'}</p>}
      {notice && <p className="guided-notice">{notice}</p>}
      <p className="guided-step">Ejercicio {state.results.length + 1} de {day.exercises.length}</p>
      <h1>{exercise.name}</h1>
      <p className="guided-note">{exercise.note}</p>

      {targetReps ? <>
        <ol className="set-row" aria-label="Series">
          {Array.from({ length: exercise.sets }, (_, index) => {
            const done = draft.completedSets[index];
            return <li key={index} className={done ? 'is-complete' : index === draft.completedSets.length ? 'is-current' : ''}>
              <small>Serie {index + 1}</small>
              <strong>{done ? <><IonIcon icon={checkmark} />{done.completedReps}</> : targetReps}</strong>
              <small>{done ? (done.loadKg === null ? 'reps' : `${done.loadKg} kg`) : 'reps'}</small>
            </li>;
          })}
        </ol>
        <section className="rep-counter">
          <button type="button" className="rep-adjust" onClick={removeRep} disabled={draft.reps === 0} aria-label="Restar repetición"><IonIcon icon={remove} /></button>
          <button type="button" className="rep-main" onClick={addRep} disabled={setsDone} aria-label={`Sumar repetición. Llevas ${draft.reps} de ${targetReps}`}>
            <span key={draft.reps}>{draft.reps}</span><small>de {targetReps} repeticiones</small>
          </button>
          <button type="button" className="rep-adjust" onClick={addRep} disabled={setsDone} aria-label="Sumar repetición"><IonIcon icon={add} /></button>
        </section>
        <section className="load-card">
          <label htmlFor="set-load"><strong>Peso de esta serie</strong><small>{prescription.previousLoadKg === null ? 'Primera vez: busca tu referencia' : `Última vez: ${prescription.previousLoadKg} kg`}</small></label>
          <span className="load-input"><input id="set-load" inputMode="decimal" enterKeyHint="done" value={loadInput} placeholder="0" onChange={(event) => { const value = event.target.value.replace(/[^\d.,]/g, '').slice(0, 6); change((current) => withDraft(current, (item) => ({ ...item, loadInput: value }))); }} /> kg</span>
          <p>{prescription.progressionNote}</p>
        </section>
      </> : <section className="timer-counter">
        <strong>{formatClock(timed)}</strong>
        <span>de {formatClock(targetSeconds ?? 0)}</span>
      </section>}

      <Technique exercise={exercise} />
      {next && <p className="guided-next"><small>Después</small><strong>{next.name}</strong></p>}
    </main>

    {!rating && <footer className="guided-action">
      {rest > 0 && <div className="rest-strip" role="timer" aria-label={`Descanso: ${formatClock(rest)}`}>
        <i style={{ transform: `scaleX(${state.restSeconds ? Math.min(1, rest / state.restSeconds) : 0})` }} />
        <span><small>Descanso</small><strong>{formatClock(rest)}</strong></span>
        <button type="button" onClick={() => change((current) => ({ ...current, restSeconds: current.restSeconds + 15, restEndsAt: current.restEndsAt ? new Date(Date.parse(current.restEndsAt) + 15_000).toISOString() : null }))}>+15 s</button>
        <button type="button" onClick={() => change((current) => ({ ...current, restEndsAt: null }))} aria-label="Saltar descanso"><IonIcon icon={playSkipForward} /></button>
      </div>}
      {targetReps
        ? <button type="button" className="guided-primary" onClick={() => setsDone ? setRating(true) : completeSet(draft.reps || targetReps)}>
          {setsDone ? 'Continuar' : draft.reps ? `Terminar serie con ${draft.reps}` : `Completar serie ${setNumber} · ${targetReps} reps`}
        </button>
        : <div className="guided-action-row">
          <button type="button" className="guided-primary" onClick={timed >= (targetSeconds ?? 0) ? endTimedExercise : toggleExerciseTimer}>
            {timed >= (targetSeconds ?? 0) ? 'Continuar' : state.exerciseRunningSince ? 'Pausar' : timed ? 'Seguir' : 'Iniciar'}
          </button>
          {timed > 0 && timed < (targetSeconds ?? 0) && <button type="button" className="guided-secondary" onClick={endTimedExercise}>Terminar</button>}
        </div>}
    </footer>}
    {!rating && targetSeconds && state.exerciseRunningSince && timed >= targetSeconds ? <AutoComplete onReach={endTimedExercise} /> : null}

    {rating && <div className="difficulty-sheet" role="dialog" aria-modal="true" aria-label="Dificultad del ejercicio"><div>
      <h2>¿Qué tan difícil fue?</h2>
      <p>Con esto ajustamos el peso y las repeticiones de la próxima semana.</p>
      <div className="difficulty-options">{DIFFICULTY.map((label, index) => <button type="button" key={label} onClick={() => rate(index + 1)}><strong>{index + 1}</strong><span>{label}</span></button>)}</div>
      {!setsDone && timed < (targetSeconds ?? 0) && <button type="button" className="text-button" onClick={() => setRating(false)}>Seguir con el ejercicio</button>}
    </div></div>}

    <IonActionSheet isOpen={menuOpen} onDidDismiss={() => setMenuOpen(false)} header={day.title} buttons={[
      ...(state.queue.length > 1 ? [{ text: 'Dejar este ejercicio para el final', icon: swapHorizontalOutline, handler: postpone }] : []),
      ...(finishedCount ? [{ text: 'Terminar ahora y guardar', icon: flagOutline, handler: () => setConfirming('finish') }] : []),
      { text: 'Descartar entrenamiento', icon: trashOutline, role: 'destructive', handler: () => setConfirming('discard') },
      { text: 'Cancelar', role: 'cancel' },
    ]} />
    <IonAlert isOpen={confirming !== null} onDidDismiss={() => setConfirming(null)}
      header={confirming === 'finish' ? '¿Terminar el entrenamiento?' : '¿Descartar el entrenamiento?'}
      message={confirming === 'finish' ? `Se guardarán ${finishedCount} de ${day.exercises.length} ejercicios.` : 'Se borrarán las series registradas en esta sesión.'}
      buttons={[
        { text: 'Cancelar', role: 'cancel' },
        confirming === 'finish'
          ? { text: 'Terminar', handler: () => finish(partial ? [...state.results, resultFor(3)] : state.results) }
          : { text: 'Descartar', role: 'destructive', handler: onDiscard },
      ]} />
  </div>;
}

/** Cierra el ejercicio por tiempo al alcanzar la meta, también si ocurrió en segundo plano. */
function AutoComplete({ onReach }: { onReach(): void }) {
  const reach = useRef(onReach);
  useEffect(() => { workoutHaptics.done(); reach.current(); }, []);
  return null;
}

function Technique({ exercise }: { exercise: WorkoutExercise }) {
  return <section className="technique">
    <h2>Técnica</h2>
    <ExerciseGuide exercise={exercise} />
    <ol className="technique-list">{(exercise.instructions?.length ? exercise.instructions : [exercise.note]).map((instruction, index) => <li key={instruction}><b>{index + 1}</b><span>{instruction}</span></li>)}</ol>
  </section>;
}
