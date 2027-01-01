import { Component, useCallback, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { IonActionSheet, IonAlert, IonButton, IonIcon } from '@ionic/react';
import { add, checkmark, checkmarkCircle, chevronDown, ellipsisHorizontal, flagOutline, pause, play, playSkipForward, remove, shareOutline, swapHorizontalOutline, trashOutline, trendingUp } from 'ionicons/icons';
import { buildWorkoutFeedback, convertText, exerciseGuide, formatLoad, getProgressivePrescription, loadFromKg, loadStep, parseDecimal, personalRecords, suggestedLoad, totalVolumeKg, weightToKg, type UserProfile, type WeightUnit, type WorkoutDay, type WorkoutExercise, type WorkoutExerciseResult, type WorkoutSession, t } from '@vitamate/domain';
import { activeWorkoutRepository, closeExercise, createActiveWorkout, currentExercise, currentLoadKg, DEFAULT_REST_SECONDS, elapsedSecondsAt, emptyExerciseDraft, exerciseSecondsAt, EXTERNAL_WORKOUT_EVENT, formatClock, pauseWorkout, rateLastExercise, readyToFinish, recordSets, restRemainingAt, resumeWorkout, settleStaleWorkout, targetFor, type ActiveExerciseDraft, type ActiveWorkoutState } from '../data/activeWorkoutRepository';
import { shareCard } from '../services/share';
import { workoutHaptics } from '../services/workoutActivity';
import { useUnits } from '../state/units';
import { exerciseGuideUrls } from '../data/staticMedia';
import { ExerciseGuide } from './ExerciseGuide';

interface Props {
  day: WorkoutDay;
  profile: UserProfile;
  history: WorkoutSession[];
  countEveryRep: boolean;
  initialState?: ActiveWorkoutState | null;
  onProgress(state: ActiveWorkoutState): void;
  onExit(): void;
  onDiscard(): void;
  onFinish(startedAt: string, durationMinutes: number, results: WorkoutExerciseResult[]): void;
}

interface Summary { minutes: number; results: WorkoutExerciseResult[]; feedback: string; records: ReturnType<typeof personalRecords>; volumeKg: number }

const DIFFICULTY: Array<[number, string]> = [[2, 'Fácil'], [3, 'Bien'], [4, 'Difícil'], [5, 'Al límite']];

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

export function GuidedWorkout({ day, profile, history, countEveryRep, initialState, onProgress, onExit, onDiscard, onFinish }: Props) {
  const units = useUnits();
  const [state, setState] = useState<ActiveWorkoutState>(() => initialState?.day.id === day.id ? initialState : createActiveWorkout(day, profile.completedAt));
  const [rating, setRating] = useState(() => readyToFinish(state));
  const [summary, setSummary] = useState<Summary | null>(null);
  const [notice, setNotice] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirming, setConfirming] = useState<'finish' | 'discard' | null>(null);
  const [undo, setUndo] = useState<ActiveWorkoutState | null>(null);
  const main = useRef<HTMLElement>(null);
  const restAnnounced = useRef<string | null>(null);
  const now = useNow(!summary);

  // Ya guardada, la sesión no vuelve a escribirse como si siguiera en curso.
  const finished = useRef(false);
  useEffect(() => { if (state.queue.length && !finished.current) onProgress(state); }, [state, onProgress]);

  useEffect(() => {
    const settle = () => { if (!finished.current) setState((current) => settleStaleWorkout(current)); };
    // Series marcadas desde la pantalla bloqueada: el guardado ya las tiene.
    const reload = () => {
      if (finished.current) return;
      const stored = activeWorkoutRepository.load(profile.completedAt);
      if (!stored || stored.day.id !== day.id) return;
      setState(stored);
      setUndo(null);
      if (readyToFinish(stored)) setRating(true);
    };
    window.addEventListener('vitamate:native-resume', settle);
    window.addEventListener(EXTERNAL_WORKOUT_EVENT, reload);
    return () => {
      window.removeEventListener('vitamate:native-resume', settle);
      window.removeEventListener(EXTERNAL_WORKOUT_EVENT, reload);
    };
  }, [day.id, profile.completedAt]);

  const change = useCallback((recipe: (current: ActiveWorkoutState) => ActiveWorkoutState) => {
    setState((current) => ({ ...recipe(current), updatedAt: new Date().toISOString() }));
  }, []);

  const exercise = currentExercise(state);
  const running = Boolean(state.runningSince);
  const elapsed = elapsedSecondsAt(state, now);
  const rest = restRemainingAt(state, now);

  useEffect(() => {
    if (finished.current || !state.restEndsAt || rest > 0 || restAnnounced.current === state.restEndsAt) return;
    restAnnounced.current = state.restEndsAt;
    if (Date.now() - Date.parse(state.restEndsAt) < 3000) workoutHaptics.done();
    setState((current) => ({ ...current, restEndsAt: null, rateable: null }));
    setUndo(null);
  }, [rest, state.restEndsAt]);

  const finish = (results: WorkoutExerciseResult[]) => {
    if (finished.current) return;
    finished.current = true;
    const minutes = Math.max(1, Math.round(elapsedSecondsAt(state) / 60));
    const session = { id: 'actual', workoutDayId: day.id, workoutTitle: day.title, completedAt: new Date().toISOString(), durationMinutes: minutes, perceivedEffort: 5, exerciseResults: results } satisfies WorkoutSession;
    setSummary({ minutes, results, feedback: buildWorkoutFeedback(profile, history, results, minutes), records: personalRecords([...history, session]).filter(({ sessionId }) => sessionId === session.id), volumeKg: totalVolumeKg([session]) });
    setRating(false);
    workoutHaptics.done();
    onFinish(state.startedAt, minutes, results);
  };

  if (summary) return <WorkoutSummary summary={summary} day={day} name={profile.preferredName} onExit={onExit} />;
  if (!exercise) return <div className="guided-workout guided-workout--summary"><h1>Este entrenamiento ya no tiene ejercicios pendientes</h1><IonButton className="primary-button" onClick={onDiscard}>Volver a mi plan</IonButton></div>;

  const draft = state.drafts[exercise.id] ?? emptyExerciseDraft();
  const prescription = getProgressivePrescription(exercise, history);
  const target = targetFor(state, exercise);
  const targetReps = target.reps;
  const targetSeconds = exercise.targetSeconds ? exercise.targetSeconds * exercise.sets : null;
  const setNumber = Math.min(exercise.sets, draft.completedSets.length + 1);
  const setsDone = draft.completedSets.length >= exercise.sets;
  const setsLeft = exercise.sets - draft.completedSets.length;
  const plannedReps = draft.plannedReps ?? targetReps ?? 0;
  const loadUnit = draft.loadUnit ?? units.weight;
  const loadKg = currentLoadKg(state, exercise);
  const loadText = draft.loadInput !== null && draft.loadKg !== undefined ? draft.loadInput : loadKg === null ? '' : String(draft.completedSets.length || draft.loadInput !== null ? loadFromKg(loadKg, loadUnit) : suggestedLoad(loadKg, loadUnit));
  const timed = Math.min(exerciseSecondsAt(state, exercise.id, now), targetSeconds ?? Number.MAX_SAFE_INTEGER);
  const timedDone = timed >= (targetSeconds ?? 0);
  const exerciseShare = targetReps ? Math.min(1, (draft.completedSets.length + (countEveryRep ? draft.reps / targetReps : 0)) / exercise.sets) : targetSeconds ? timed / targetSeconds : 0;
  const next = day.exercises.find(({ id }) => id === state.queue[1]);
  const rateable = state.results.find(({ exerciseId }) => exerciseId === state.rateable);

  const withDraft = (current: ActiveWorkoutState, changes: Partial<ActiveExerciseDraft>): ActiveWorkoutState => ({
    ...current,
    drafts: { ...current.drafts, [exercise.id]: { ...(current.drafts[exercise.id] ?? emptyExerciseDraft()), ...changes } },
  });
  /** La sugerencia se registra ya redondeada a un disco real, no como 40.82 kg. */
  const settledLoad = (current: ActiveWorkoutState) => {
    const value = parseDecimal(loadText);
    return withDraft(current, { loadInput: loadText, loadUnit, loadKg: value === null ? null : weightToKg(value, loadUnit) });
  };
  const setLoad = (text: string, unit = loadUnit) => {
    const value = parseDecimal(text);
    change((current) => withDraft(current, { loadInput: text, loadUnit: unit, loadKg: value === null ? null : weightToKg(value, unit) }));
  };
  const stepLoad = (direction: 1 | -1) => {
    workoutHaptics.tap();
    const value = parseDecimal(loadText);
    // Desde vacío se empieza en un peso real, no en 2.5.
    if (value === null) return setLoad(loadUnit === 'lb' ? '20' : '10');
    setLoad(String(Math.max(0, Math.round((value + direction * loadStep(loadUnit)) * 100) / 100)));
  };
  const toggleLoadUnit = () => {
    const unit: WeightUnit = loadUnit === 'kg' ? 'lb' : 'kg';
    workoutHaptics.tap();
    setLoad(loadKg === null ? '' : String(loadFromKg(loadKg, unit)), unit);
  };
  const stepReps = (direction: 1 | -1) => {
    workoutHaptics.tap();
    change((current) => withDraft(current, { plannedReps: Math.min(99, Math.max(1, plannedReps + direction)) }));
  };

  const complete = (options: { reps?: number; count?: number }) => {
    if (setsDone) return;
    const after = recordSets(settledLoad(state), options);
    setUndo(state);
    setState(after);
    setNotice('');
    workoutHaptics.set();
    main.current?.scrollTo({ top: 0, behavior: 'smooth' });
    if (readyToFinish(after)) setRating(true);
  };
  const undoLast = () => {
    if (!undo) return;
    workoutHaptics.tap();
    // Se recupera el avance; el reloj general nunca retrocede.
    setState((current) => ({ ...undo, elapsedSeconds: current.elapsedSeconds, runningSince: current.runningSince, updatedAt: new Date().toISOString() }));
    setUndo(null);
    setRating(false);
  };

  const addRep = () => {
    if (!targetReps || setsDone) return;
    if (draft.reps + 1 >= targetReps) return complete({ reps: targetReps });
    workoutHaptics.tap();
    change((current) => withDraft({ ...resumeWorkout(current), restEndsAt: null }, { reps: draft.reps + 1, repTimestamps: [...draft.repTimestamps, new Date().toISOString()] }));
  };
  const removeRep = () => {
    workoutHaptics.tap();
    change((current) => withDraft(current, { reps: Math.max(0, draft.reps - 1), repTimestamps: draft.repTimestamps.slice(0, -1) }));
  };

  const stopExerciseTimer = (current: ActiveWorkoutState): ActiveWorkoutState => {
    if (!current.exerciseRunningSince) return current;
    return { ...withDraft(current, { timedSeconds: Math.min(exerciseSecondsAt(current, exercise.id), targetSeconds ?? Number.MAX_SAFE_INTEGER) }), exerciseRunningSince: null };
  };
  const toggleExerciseTimer = () => {
    workoutHaptics.tap();
    change((current) => current.exerciseRunningSince ? stopExerciseTimer(current) : { ...resumeWorkout(current), exerciseRunningSince: new Date().toISOString(), restEndsAt: null });
  };
  const endTimedExercise = (seconds?: number) => {
    const stopped = stopExerciseTimer(resumeWorkout(state));
    const settled = seconds === undefined ? stopped : withDraft(stopped, { timedSeconds: seconds });
    setUndo(state);
    workoutHaptics.set();
    if (state.queue.length < 2) { setState(settled); setRating(true); return; }
    const restSeconds = exercise.restSeconds || DEFAULT_REST_SECONDS;
    setState({ ...closeExercise(settled), restSeconds, restEndsAt: new Date(Date.now() + restSeconds * 1000).toISOString() });
  };

  const postpone = () => {
    if (state.queue.length < 2) return;
    setNotice(t`${exercise.name} quedó al final.`);
    setRating(false);
    setUndo(null);
    change((current) => { const stopped = stopExerciseTimer(current); return { ...stopped, queue: [...stopped.queue.slice(1), stopped.queue[0]], restEndsAt: null }; });
  };

  /** Sólo entre lo que autorizó el profesional y antes de la primera serie. El ejercicio original queda como alternativa. */
  const swapFor = (next: { slug: string; name: string }) => change((current) => ({ ...current, day: { ...current.day, exercises: current.day.exercises.map((item) => item.id !== exercise.id ? item : { ...item, slug: next.slug, name: next.name, instructions: exerciseGuide(next.slug)?.instructions ?? [], mediaUrl: exerciseGuideUrls[next.slug] ?? null, prescribed: { loadKg: null }, alternatives: [{ slug: item.slug, name: item.name }, ...(item.alternatives ?? []).filter(({ slug }) => slug !== next.slug)] }) }, targets: Object.fromEntries(Object.entries(current.targets ?? {}).map(([id, target]) => [id, id === exercise.id ? { ...target, loadKg: null } : target])) }));
  const partial = draft.completedSets.length > 0 || timed > 0;
  const finishedCount = state.results.length + (partial ? 1 : 0);
  const undoLabel = undo && <button type="button" onClick={undoLast}>Deshacer</button>;

  return <div className="guided-workout">
    <header className="guided-header">
      <button type="button" className="guided-round" onClick={onExit} aria-label="Minimizar y conservar la sesión"><IonIcon icon={chevronDown} /></button>
      <button type="button" className={`guided-clock${running ? '' : ' is-paused'}`} onClick={() => { workoutHaptics.tap(); change((current) => current.runningSince ? pauseWorkout(current) : resumeWorkout(current)); }} aria-label={running ? 'Pausar entrenamiento' : 'Reanudar entrenamiento'}>
        <IonIcon icon={running ? pause : play} /><strong>{formatClock(elapsed)}</strong>
      </button>
      <button type="button" className="guided-round" onClick={() => setMenuOpen(true)} aria-label="Más opciones"><IonIcon icon={ellipsisHorizontal} /></button>
    </header>
    <div className="guided-segments" role="img" aria-label={t`Ejercicio ${state.results.length + 1} de ${day.exercises.length}`}>
      {day.exercises.map((item, index) => <i key={item.id}><span style={{ transform: `scaleX(${index < state.results.length ? 1 : index === state.results.length ? exerciseShare : 0})` }} /></i>)}
    </div>
    <main key={exercise.id} ref={main}>
      {!running && <p className="guided-notice guided-notice--paused">{state.autoPaused ? 'La pausamos porque llevabas mucho sin registrar nada. Toca el reloj para seguir.' : 'En pausa. Toca el reloj para seguir.'}</p>}
      {notice && <p className="guided-notice">{notice}</p>}
      {rateable && <section className="rate-strip" aria-label={t`Dificultad de ${rateable.exerciseName}`}><p>¿Cómo se sintió <strong>{rateable.exerciseName}</strong>?</p><div>{DIFFICULTY.map(([value, label]) => <button type="button" key={value} onClick={() => { workoutHaptics.tap(); setState((current) => rateLastExercise(current, value)); }}>{label}</button>)}</div></section>}
      <p className="guided-step">Ejercicio {state.results.length + 1} de {day.exercises.length}</p>
      <h1>{exercise.name}</h1>
      {!rateable && <p className="guided-note">{exercise.note}</p>}

      {targetReps ? <>
        <ol className="set-row" aria-label="Series">
          {Array.from({ length: exercise.sets }, (_, index) => {
            const done = draft.completedSets[index];
            return <li key={index} className={done ? 'is-complete' : index === draft.completedSets.length ? 'is-current' : ''}>
              <small>Serie {index + 1}</small>
              <strong>{done ? <><IonIcon icon={checkmark} />{done.completedReps}</> : targetReps}</strong>
              <small>{done && done.loadKg !== null ? formatLoad(done.loadKg, loadUnit) : 'reps'}</small>
            </li>;
          })}
        </ol>
        {countEveryRep && <section className="rep-counter">
          <button type="button" className="rep-adjust" onClick={removeRep} disabled={draft.reps === 0} aria-label="Restar repetición"><IonIcon icon={remove} /></button>
          <button type="button" className="rep-main" onClick={addRep} disabled={setsDone} aria-label={t`Sumar repetición. Llevas ${draft.reps} de ${targetReps}`}>
            <span key={draft.reps}>{draft.reps}</span><small>de {targetReps} repeticiones</small>
          </button>
          <button type="button" className="rep-adjust" onClick={addRep} disabled={setsDone} aria-label="Sumar repetición"><IonIcon icon={add} /></button>
        </section>}
        <section className="set-steppers">
          {!countEveryRep && <div className="stepper"><span className="stepper-label">Reps</span>
            <button type="button" onClick={() => stepReps(-1)} disabled={setsDone || plannedReps <= 1} aria-label="Una repetición menos"><IonIcon icon={remove} /></button>
            <output aria-live="polite">{plannedReps}</output>
            <button type="button" onClick={() => stepReps(1)} disabled={setsDone} aria-label="Una repetición más"><IonIcon icon={add} /></button>
          </div>}
          <div className="stepper"><span className="stepper-label">Peso <button type="button" className="unit-toggle" onClick={toggleLoadUnit} aria-label={t`Unidad: ${loadUnit}. Cambiar a ${loadUnit === 'kg' ? 'libras' : 'kilos'}`}><b className={loadUnit === 'kg' ? 'is-active' : ''}>kg</b><b className={loadUnit === 'lb' ? 'is-active' : ''}>lb</b></button></span>
            <button type="button" onClick={() => stepLoad(-1)} disabled={!parseDecimal(loadText)} aria-label={t`Bajar ${loadStep(loadUnit)} ${loadUnit}`}><IonIcon icon={remove} /></button>
            <input aria-label={t`Peso en ${loadUnit}`} inputMode="decimal" enterKeyHint="done" value={loadText} placeholder="–" onChange={(event) => setLoad(event.target.value.replace(/[^\d.,]/g, '').slice(0, 6))} />
            <button type="button" onClick={() => stepLoad(1)} aria-label={t`Subir ${loadStep(loadUnit)} ${loadUnit}`}><IonIcon icon={add} /></button>
          </div>
        </section>
        <p className="guided-tip">{prescription.previousLoadKg === null ? '' : t`Última vez: ${formatLoad(prescription.previousLoadKg, loadUnit)}. `}{convertText(prescription.progressionNote, { ...units, weight: loadUnit })}</p>
      </> : <section className="timer-counter">
        <strong>{formatClock(timed)}</strong>
        <span>de {formatClock(targetSeconds ?? 0)}</span>
      </section>}

      <Technique exercise={exercise} />
      {next && <p className="guided-next"><small>Después</small><strong>{next.name}</strong></p>}
    </main>

    {!rating && <footer className="guided-action">
      {rest > 0 && <div className="rest-strip" role="timer" aria-label={t`Descanso: ${formatClock(rest)}`}>
        <i style={{ transform: `scaleX(${state.restSeconds ? Math.min(1, rest / state.restSeconds) : 0})` }} />
        <span><small>Descanso</small><strong>{formatClock(rest)}</strong></span>
        {undoLabel}
        <button type="button" onClick={() => change((current) => ({ ...current, restSeconds: current.restSeconds + 15, restEndsAt: current.restEndsAt ? new Date(Date.parse(current.restEndsAt) + 15_000).toISOString() : null }))}>+15 s</button>
        <button type="button" onClick={() => change((current) => ({ ...current, restEndsAt: null }))} aria-label="Saltar descanso"><IonIcon icon={playSkipForward} /></button>
      </div>}
      {targetReps
        ? setsDone
          ? <button type="button" className="guided-primary" onClick={() => setRating(true)}>Terminar entrenamiento</button>
          : <>
            <button type="button" className="guided-primary guided-primary--set" onClick={() => complete({ reps: countEveryRep ? draft.reps || targetReps : plannedReps })}><strong>Hice {repsLabel(countEveryRep ? draft.reps || targetReps : plannedReps, !countEveryRep && plannedReps === targetReps)}</strong><small>Serie {setNumber} de {exercise.sets}</small></button>
            {setsLeft > 1 && !(countEveryRep && draft.reps) && <button type="button" className="guided-all" onClick={() => complete({ count: setsLeft })}>{draft.completedSets.length ? t`Ya hice las ${setsLeft} series que faltan` : t`Ya hice las ${exercise.sets} series completas`}</button>}
          </>
        : <><div className="guided-action-row">
          <button type="button" className="guided-primary" onClick={timedDone ? () => endTimedExercise() : toggleExerciseTimer}>
            {timedDone ? 'Continuar' : state.exerciseRunningSince ? 'Pausar' : timed ? 'Continuar' : t`Iniciar ${formatClock(targetSeconds ?? 0)}`}
          </button>
          {timed > 0 && !timedDone && <button type="button" className="guided-secondary" onClick={() => endTimedExercise()}>Terminar</button>}
        </div>
        {!timed && <button type="button" className="guided-all" onClick={() => endTimedExercise(targetSeconds ?? 0)}>Ya lo hice completo</button>}</>}
    </footer>}
    {!rating && targetSeconds && state.exerciseRunningSince && timedDone ? <AutoComplete onReach={() => endTimedExercise()} /> : null}

    {rating && <div className="difficulty-sheet" role="dialog" aria-modal="true" aria-label="Terminar entrenamiento"><div>
      <h2>¡Era el último!</h2>
      <p>¿Cómo se sintió {exercise.name}? Con eso guardamos la sesión.</p>
      <div className="difficulty-options">{DIFFICULTY.map(([value, label]) => <button type="button" key={value} onClick={() => finish(closeExercise(state, value).results)}><span>{label}</span></button>)}</div>
      {undo ? <button type="button" className="text-button" onClick={undoLast}>Deshacer</button> : <button type="button" className="text-button" onClick={() => setRating(false)}>Volver al ejercicio</button>}
    </div></div>}

    <IonActionSheet isOpen={menuOpen} onDidDismiss={() => setMenuOpen(false)} header={day.title} buttons={[
      ...(state.queue.length > 1 ? [{ text: 'Dejar este ejercicio para el final', icon: swapHorizontalOutline, handler: postpone }] : []),
      ...(partial ? [] : (exercise.alternatives ?? []).map((next) => ({ text: t`Cambiar por ${next.name}`, icon: swapHorizontalOutline, handler: () => { swapFor(next); } }))),
      ...(finishedCount ? [{ text: 'Terminar ahora y guardar', icon: flagOutline, handler: () => setConfirming('finish') }] : []),
      { text: 'Descartar entrenamiento', icon: trashOutline, role: 'destructive', handler: () => setConfirming('discard') },
      { text: 'Cancelar', role: 'cancel' },
    ]} />
    <IonAlert isOpen={confirming !== null} onDidDismiss={() => setConfirming(null)}
      header={confirming === 'finish' ? '¿Terminar el entrenamiento?' : '¿Descartar el entrenamiento?'}
      message={confirming === 'finish' ? t`Se guardarán ${finishedCount} de ${day.exercises.length} ejercicios.` : 'Se borrarán las series registradas en esta sesión.'}
      buttons={[
        { text: 'Cancelar', role: 'cancel' },
        confirming === 'finish'
          ? { text: 'Terminar', handler: () => finish(partial ? closeExercise(state).results : state.results) }
          : { text: 'Descartar', role: 'destructive', handler: onDiscard },
      ]} />
  </div>;
}

const repsLabel = (reps: number, whole: boolean) => reps === 1 ? '1 repetición' : whole ? t`las ${reps} repeticiones` : t`${reps} repeticiones`;

function WorkoutSummary({ summary, day, name, onExit }: { summary: Summary; day: WorkoutDay; name: string; onExit(): void }) {
  const units = useUnits();
  const [message, setMessage] = useState('');
  const reps = summary.results.reduce((sum, item) => sum + item.completedReps, 0);
  const volume = summary.volumeKg ? formatLoad(summary.volumeKg, units.weight) : null;
  const share = () => void shareCard({
    art: { icon: 'workouts', tier: summary.records.length ? 3 : 4 }, value: day.title, title: summary.records[0] ? t`Nuevo récord: ${summary.records[0].exerciseName}, ${formatLoad(summary.records[0].loadKg, units.weight)}` : 'Entrenamiento terminado',
    stats: [{ value: String(summary.minutes), label: 'minutos' }, { value: String(summary.results.length), label: 'ejercicios' }, volume ? { value: volume, label: 'levantados' } : { value: String(reps), label: 'repeticiones' }],
  }).catch(() => setMessage('No pudimos abrir el menú para compartir.'));
  return <div className="guided-workout guided-workout--summary">
    <div className="workout-complete-icon"><IonIcon icon={checkmarkCircle} /></div>
    <h1>¡Listo, {name}!</h1>
    <p className="summary-title">{day.title}</p>
    <div className="completion-stats">
      <div><strong>{summary.minutes}</strong><span>minutos</span></div>
      <div><strong>{summary.results.length}</strong><span>{summary.results.length === 1 ? 'ejercicio' : 'ejercicios'}</span></div>
      <div><strong>{volume ? volume.split(' ')[0] : reps}</strong><span>{volume ? t`${units.weight} levantados` : 'repeticiones'}</span></div>
    </div>
    {summary.records.map((record) => <p className="summary-record" key={record.exerciseSlug}><IonIcon icon={trendingUp} /><span><strong>Nuevo récord</strong><small>{record.exerciseName} con {formatLoad(record.loadKg, units.weight)}</small></span></p>)}
    <section className="feedback-card"><h2>Para tu próxima sesión</h2><p>{convertText(summary.feedback, units)}</p></section>
    {message && <p className="form-error" role="alert">{message}</p>}
    <IonButton className="primary-button" expand="block" onClick={onExit}>Continuar</IonButton>
    <button type="button" className="guided-all" onClick={share}><IonIcon icon={shareOutline} />Compartir</button>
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
