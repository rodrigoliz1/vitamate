import { LearnDoor } from '../vitalearn/Door';
import { RunDoor } from '../vitarun/Door';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IonAlert, IonButton, IonContent, IonIcon, IonModal, IonPage, IonToast } from '@ionic/react';
import { Link, useHistory, useLocation } from 'react-router-dom';
import { addCircle, barbellOutline, chatbubbleEllipsesOutline, checkmarkCircle, chevronForward, closeOutline, createOutline, flameOutline, homeOutline, playCircleOutline, shareOutline, timeOutline, trashOutline } from 'ionicons/icons';
import { buildWeeklyWorkoutBalance, convertText, formatLoad, generateStarterWorkoutPlan, getLocalWeekKey, getProgressivePrescription, recentSessions, sessionsThisWeek, trainingDayKey, trainingWeek, weekMessage, type SocialPerson, type TrainingEnvironment, type WorkoutDay, type WorkoutExerciseResult, type WorkoutSession, t, dateText, translate } from '@vitamate/domain';
import { BrandMark } from '../components/BrandMark';
import { ExerciseGuide } from '../components/ExerciseGuide';
import { GuidedWorkout, GuidedWorkoutBoundary } from '../components/GuidedWorkout';
import type { VitamateSnapshot } from '../data/localRepository';
import { ActivityForm, type NewActivity } from '../social/ActivityForm';
import { sharedLine } from '../social/sports';
import { IntimacyForm } from '../care/IntimacyForm';
import { PrivateIntro } from '../social/PrivateSpace';
import { Sheet } from '../social/Sheets';
import type { PrivateLog } from '../state/usePrivate';
import { exerciseGuideUrls } from '../data/staticMedia';
import { activeWorkoutRepository, createActiveWorkout, elapsedSecondsAt, formatClock, resumeWorkout, type ActiveWorkoutState } from '../data/activeWorkoutRepository';
import { requestWorkoutNotifications } from '../services/workoutActivity';
import { Medal } from '../components/Medal';
import { shareCard } from '../services/share';
import type { PatientPlan } from '@vitamate/domain/pro';
import { askChange, ManagedBanner } from '../pro/Managed';
import { useToday } from '../state/today';
import { useUnits } from '../state/units';
import { weekShareCard } from '../state/useAchievements';

interface Props {
  snapshot: VitamateSnapshot;
  onCompleteWorkout(day: WorkoutDay, startedAt: string, durationMinutes: number, results: WorkoutExerciseResult[]): void;
  onUpdateWorkout(
    id: string,
    changes: {
      workoutTitle: string;
      activityType: WorkoutSession['activityType'];
      completedAt: string;
      durationMinutes: number;
      caloriesBurned: number;
      perceivedEffort: number;
    },
  ): void;
  onDeleteWorkout(id: string): void;
  onAddManualWorkout(workout: { workoutDayId: string; title: string; activityType: WorkoutSession['activityType']; completedAt: string; durationMinutes: number; caloriesBurned: number; perceivedEffort: number }): unknown;
  onAddActivity(activity: NewActivity): void;
  managed: PatientPlan | null;
  friends: SocialPerson[];
  log: PrivateLog;
}

const Entrenar = ({ snapshot, managed, onCompleteWorkout, onUpdateWorkout, onDeleteWorkout, onAddManualWorkout, onAddActivity, friends, log }: Props) => {
  const units = useUnits();
  const profile = snapshot.profile;
  const [fullHistory, setFullHistory] = useState(false);
  const shownSessions = useMemo(() => fullHistory ? [...snapshot.workoutSessions].sort((left, right) => right.completedAt.localeCompare(left.completedAt)) : recentSessions(snapshot.workoutSessions).slice(0, 5), [fullHistory, snapshot.workoutSessions]);
  const location = useLocation();
  const router = useHistory();
  const profileKey = profile?.completedAt ?? '';
  const activeProgress = useRef<ActiveWorkoutState | null>(null);
  const [saved, setSaved] = useState<ActiveWorkoutState | null>(() => activeWorkoutRepository.load(profileKey));
  const [activeDay, setActiveDay] = useState<WorkoutDay | null>(null);
  const [replacement, setReplacement] = useState<WorkoutDay | null>(null);
  const guides = exerciseGuideUrls;
  const today = useToday();
  const [message, setMessage] = useState('');
  const [marking, setMarking] = useState<WorkoutDay | null>(null);
  const [editing, setEditing] = useState<WorkoutSession | null>(null);
  const [adding, setAdding] = useState<'activity' | 'intro' | 'intimate' | null>(null);
  const [environment, setEnvironment] = useState<TrainingEnvironment>(() => (profile?.trainingPreference === 'home' ? 'home' : 'gym'));
  const plan = useMemo(() => (profile && snapshot.workoutPlan?.version !== 'professional' ? generateStarterWorkoutPlan(profile, new Date(), environment) : snapshot.workoutPlan), [profile, environment, snapshot.workoutPlan]);
  const weekly = sessionsThisWeek(snapshot.workoutSessions);
  const balance = profile ? buildWeeklyWorkoutBalance(profile, snapshot.workoutSessions) : null;
  useEffect(() => {
    document.body.classList.toggle('guided-workout-active', Boolean(activeDay));
    return () => document.body.classList.remove('guided-workout-active');
  }, [activeDay]);
  const days = useMemo(
    () =>
      plan?.days.map((day) => ({
        ...day,
        exercises: day.exercises.map((exercise) => ({
          ...exercise,
          mediaUrl: guides[exercise.slug] ?? exercise.mediaUrl,
        })),
      })) ?? [],
    [plan, guides],
  );

  // `today` vuelve a calcular la semana a medianoche: el lunes regresan todos.
  const week = useMemo(() => trainingWeek(days, snapshot.workoutSessions, new Date(`${today}T12:00:00`)), [days, snapshot.workoutSessions, today]);
  // Al volver de una sesión, su tarjeta se despide antes de salir de la lista.
  const pendingKeys = week.pending.map(({ id }) => trainingDayKey(id)).join();
  const [shownKeys, setShownKeys] = useState(pendingKeys);
  useEffect(() => {
    if (activeDay || shownKeys === pendingKeys) return undefined;
    const kept = new Set(pendingKeys.split(','));
    const leaving = shownKeys.split(',').some((key) => key && !kept.has(key));
    const timer = window.setTimeout(() => setShownKeys(pendingKeys), leaving ? 1100 : 0);
    return () => window.clearTimeout(timer);
  }, [activeDay, pendingKeys, shownKeys]);
  const pendingSet = new Set(pendingKeys.split(','));
  const shownSet = new Set([...shownKeys.split(','), ...pendingSet]);
  const cards = days.filter(({ id }) => shownSet.has(trainingDayKey(id)));
  const nextKey = week.pending[0] && trainingDayKey(week.pending[0].id);

  useEffect(() => activeWorkoutRepository.subscribe(() => setSaved(activeWorkoutRepository.load(profileKey))), [profileKey]);

  const openWorkout = useCallback((progress: ActiveWorkoutState) => {
    activeProgress.current = progress;
    setActiveDay(progress.day);
  }, []);
  // La barra de sesión, la Dynamic Island y los avisos entran por aquí.
  useEffect(() => {
    if (location.pathname !== '/entrenar' || !new URLSearchParams(location.search).has('sesion')) return;
    const current = activeWorkoutRepository.load(profileKey);
    if (current) openWorkout(current);
    router.replace('/entrenar');
  }, [location.pathname, location.search, openWorkout, profileKey, router]);

  const closeWorkout = () => {
    activeProgress.current = null;
    setActiveDay(null);
  };
  const discardWorkout = () => {
    activeWorkoutRepository.clear();
    closeWorkout();
  };
  const saveWorkoutProgress = useCallback((progress: ActiveWorkoutState) => {
    activeProgress.current = progress;
    activeWorkoutRepository.save(progress);
  }, []);
  const beginWorkout = (day: WorkoutDay) => {
    if (!profile) return;
    void requestWorkoutNotifications();
    const targets = Object.fromEntries(day.exercises.map((exercise) => {
      const prescription = getProgressivePrescription(exercise, snapshot.workoutSessions);
      return [exercise.id, { reps: exercise.targetReps ? prescription.targetRepsPerSet : null, loadKg: prescription.suggestedLoadKg ?? prescription.previousLoadKg }];
    }));
    openWorkout(createActiveWorkout(day, profile.completedAt, Date.now(), targets));
  };
  // Hoy lleva directo a la sesión que toca con /entrenar?empezar=<día>.
  const startRequested = new URLSearchParams(location.search).get('empezar');
  useEffect(() => {
    if (location.pathname !== '/entrenar' || !startRequested) return;
    router.replace('/entrenar');
    const day = days.find(({ id }) => id === startRequested);
    if (day) startWorkout(day);
    // Dependencias a propósito: una sola vez por enlace.
  }, [startRequested, location.pathname]);
  const startWorkout = (day: WorkoutDay) => {
    const current = activeWorkoutRepository.load(profileKey);
    if (!current) beginWorkout(day);
    else if (current.day.id === day.id) openWorkout(resumeWorkout(current));
    else setReplacement(day);
  };

  return (
    <IonPage className="app-page">
      <IonContent fullscreen>
        <main className="page-shell">
          <header className="app-header">
            <BrandMark compact />
            <span className="date-pill">{weekly.length} {weekly.length === 1 ? 'sesión' : 'sesiones'} esta semana</span>
          </header>
          <section className="page-title">
            <p className="eyebrow">Entrenar</p>
            <h1>{plan?.name ?? 'Tu plan semanal'}</h1>
            <p>{plan?.note}</p>
          </section>
          <RunDoor />
          {managed ? <ManagedBanner plan={managed} /> : <section className="training-location-card" aria-labelledby="training-location-title">
            <div>
              <p className="eyebrow">Decisión de hoy</p>
              <h2 id="training-location-title">¿Dónde vas a entrenar?</h2>
              <p>Cámbialo cuando quieras; adaptamos los ejercicios.</p>
            </div>
            <div className="training-location-options" role="group" aria-label="Lugar del entrenamiento">
              <button type="button" className={environment === 'gym' ? 'is-active' : ''} aria-pressed={environment === 'gym'} onClick={() => setEnvironment('gym')}>
                <IonIcon icon={barbellOutline} />
                <span>
                  <strong>Gimnasio</strong>
                  <small>Barras, máquinas y poleas</small>
                </span>
              </button>
              <button type="button" className={environment === 'home' ? 'is-active' : ''} aria-pressed={environment === 'home'} onClick={() => setEnvironment('home')}>
                <IonIcon icon={homeOutline} />
                <span>
                  <strong>En casa</strong>
                  <small>Peso corporal, mochila o mancuernas</small>
                </span>
              </button>
            </div>
          </section>}
          {plan?.status === 'needs_professional_review' ? (
            <section className="safety-notice">
              <strong>Plan pendiente de revisión</strong>
              <p>Por tus respuestas de seguridad, consulta a un profesional antes de iniciar un programa personalizado.</p>
            </section>
          ) : days.length > 0 && (
            <>
              {week.complete && cards.length === 0 ? (
                <section className="week-done" aria-labelledby="week-done-title">
                  <Medal icon="weeks" tier={5} size={112} />
                  <p className="week-done-label"><IonIcon icon={checkmarkCircle} /> Semana completada</p>
                  <h2 id="week-done-title">¡Bien hecho, {profile?.preferredName}!</h2>
                  <p>{weekMessage(getLocalWeekKey(new Date(`${today}T12:00:00`)))}</p>
                  <dl>
                    <div><dt>{week.totals.sessions === 1 ? 'sesión' : 'sesiones'}</dt><dd>{week.totals.sessions}</dd></div>
                    <div><dt>minutos</dt><dd>{week.totals.minutes}</dd></div>
                    {week.totals.volumeKg > 0 ? <div><dt>levantados</dt><dd>{formatLoad(week.totals.volumeKg, units.weight)}</dd></div> : week.totals.calories > 0 && <div><dt>kcal</dt><dd>{week.totals.calories}</dd></div>}
                  </dl>
                  <button type="button" onClick={() => void shareCard(weekShareCard(week, units)).catch(() => setMessage('No pudimos abrir el menú para compartir.'))}><IonIcon icon={shareOutline} /> Compartir</button>
                  <small>El lunes vuelven tus {days.length} entrenamientos. Mientras, camina, estira y duerme bien.</small>
                </section>
              ) : (
                <section className="week-progress" aria-label={t`${week.done.length} de ${days.length} entrenamientos completados`}>
                  <header><h2>Tu semana</h2><strong>{week.done.length} de {days.length}</strong></header>
                  <div className="week-progress-track" aria-hidden="true">{days.map((day, index) => <i key={day.id} className={index < week.done.length ? 'is-done' : ''} />)}</div>
                  <p>{week.done.length === 0 ? 'Cada entrenamiento que termines sale de esta lista.' : week.pending.length === 1 ? 'Uno más y completas tu semana.' : t`Te faltan ${week.pending.length} para completar tu semana.`}</p>
                </section>
              )}
              <section className="workout-grid">
              {cards.map((day) => {
                const key = trainingDayKey(day.id);
                const leaving = !pendingSet.has(key);
                return <div className={`workout-slot${leaving ? ' is-leaving' : ''}`} key={key}>
                <article className="workout-card workout-card--guided">
                  {leaving && <div className="workout-card-check" role="status"><IonIcon icon={checkmarkCircle} /><strong>Completado</strong></div>}
                  <header>
                    <span className={key === nextKey ? 'is-next' : ''}>{key === nextKey ? 'Sigue' : t`Día ${days.indexOf(day) + 1}`}</span>
                    <small>
                      <IonIcon icon={timeOutline} /> {day.durationMinutes} min
                    </small>
                  </header>
                  <h2>{day.title}</h2>
                  <p>{day.focus}</p>
                  <div className="exercise-preview-row" aria-label={t`Guías de ${day.title}`}>
                    {day.exercises.map((exercise) => (
                      <div key={exercise.id}>
                        <ExerciseGuide exercise={exercise} />
                        <span>{exercise.name}</span>
                      </div>
                    ))}
                  </div>
                  <ol>
                    {day.exercises.map((item) => (
                      <li key={item.id}>
                        <span>
                          <strong>{item.name}</strong>
                          <small>{item.note}</small>
                        </span>
                        <b>
                          {item.sets} × {item.repRange}
                        </b>
                      </li>
                    ))}
                  </ol>
                  <IonButton expand="block" className="primary-button" disabled={leaving} onClick={() => startWorkout(day)}>
                    <IonIcon slot="start" icon={playCircleOutline} />
                    {saved?.day.id === day.id ? 'Continuar entrenamiento' : 'Iniciar entrenamiento'}
                  </IonButton>
                  <button type="button" className="workout-mark" disabled={leaving} onClick={() => setMarking(day)}>Ya lo hice por mi cuenta</button>
                  {managed && <button type="button" className="workout-mark" onClick={() => askChange(managed, `${day.title}: `)}>Pedir un cambio</button>}
                </article>
                </div>;
              })}
              </section>
              {week.done.length > 0 && (
                <details className="week-completed" key={week.complete ? 'todo' : 'parcial'}>
                  <summary>Completados esta semana <b>{week.done.length}</b></summary>
                  {week.done.map(({ day, session }) => (
                    <div key={day.id}>
                      <IonIcon icon={checkmarkCircle} />
                      <span><strong>{day.title}</strong><small>{dateText(new Date(session.completedAt), { weekday: 'long' })} · {session.durationMinutes} min</small></span>
                      <button type="button" onClick={() => startWorkout(day)}>Repetir</button>
                    </div>
                  ))}
                </details>
              )}
            </>
          )}
          {balance && (
            <section className="training-requirement-card">
              <div>
                <p className="eyebrow">Meta semanal flexible</p>
                <h2>
                  {balance.caloriesBurned} / {balance.targetCalories} kcal
                </h2>
                <p>{balance.remainingCalories >= 10 ? t`Te faltan unas ${balance.remainingCalories} kcal de actividad esta semana. Repártelas como mejor te quede.` : 'Objetivo semanal cubierto. Prioriza recuperación y movimiento que disfrutes.'}</p>
              </div>
              <span>
                <IonIcon icon={flameOutline} />
                <strong>{Math.min(100, Math.round((balance.caloriesBurned / balance.targetCalories) * 100))}%</strong>
                <small>
                  {balance.sessions} / {balance.targetSessions} sesiones
                </small>
              </span>
              <Link to={`/coach?draft=${encodeURIComponent(translate('Registra mi actividad física:') + ' ')}`}>
                <IonIcon icon={chatbubbleEllipsesOutline} /> Registrar otro entrenamiento
              </Link>
            </section>
          )}
          {profile && <button type="button" className="settings-group settings-row add-activity" onClick={() => setAdding('activity')}><IonIcon icon={addCircle} /><span className="settings-label">Registrar otra actividad<small>Tenis, futbol, caminata… a solas o con amigos</small></span><IonIcon icon={chevronForward} /></button>}
          {snapshot.workoutSessions.length > 0 && (
            <section className="history-section">
              <h2>{fullHistory ? 'Todas tus sesiones' : 'Sesiones recientes'}</h2>
              {!shownSessions.length && <p className="history-empty">Nada en las últimas cuatro semanas. La siguiente aparecerá aquí.</p>}
              {shownSessions.map((session) => (
                <article className="history-row" key={session.id}>
                  <span>
                    <IonIcon icon={checkmarkCircle} />
                  </span>
                  <div>
                    <strong>{session.workoutTitle}</strong>
                    <small>{dateText(new Date(session.completedAt), { dateStyle: 'medium' })}</small>
                    {session.shared && <small translate="no">{sharedLine(session)}</small>}
                  </div>
                  <b>
                    {session.durationMinutes} min{session.source === 'apple_health' ? t`${session.caloriesBurned ? t` · ${session.caloriesBurned} kcal` : ''} · Salud` : t` · RPE ${session.perceivedEffort}`}
                  </b>
                  {session.source === 'manual' && (
                    <div className="history-row-actions">
                      <button className="icon-button" aria-label={t`Editar ${session.workoutTitle}`} onClick={() => setEditing(session)}>
                        <IonIcon icon={createOutline} />
                      </button>
                    </div>
                  )}
                  {session.feedback && <p>{convertText(session.feedback, units)}</p>}
                </article>
              ))}
              {(fullHistory || snapshot.workoutSessions.length > shownSessions.length) && <button type="button" className="text-button" aria-expanded={fullHistory} onClick={() => setFullHistory((value) => !value)}>{fullHistory ? 'Ver sólo las recientes' : 'Ver todo el historial'}</button>}
            </section>
          )}
          <LearnDoor to="/vitalearn/curso/entrenamiento-fundamentos" title="Aprende a entrenar" detail="Series, descanso y técnica, en lecciones cortas" />
        </main>
      </IonContent>
      {activeDay && profile && (
        <section className="guided-workout-layer" role="dialog" aria-modal="true" aria-label={t`Entrenamiento ${activeDay.title}`}>
          <GuidedWorkoutBoundary key={activeDay.id} onExit={closeWorkout}>
            <GuidedWorkout
              day={activeDay}
              profile={profile}
              history={snapshot.workoutSessions}
              countEveryRep={snapshot.preferences.countEveryRep}
              initialState={activeProgress.current}
              onProgress={saveWorkoutProgress}
              onExit={closeWorkout}
              onDiscard={discardWorkout}
              onFinish={(startedAt, duration, results) => {
                activeWorkoutRepository.clear();
                onCompleteWorkout(activeDay, startedAt, duration, results);
              }}
            />
          </GuidedWorkoutBoundary>
        </section>
      )}
      <IonToast isOpen={Boolean(message)} message={message} duration={2600} onDidDismiss={() => setMessage('')} />
      <IonAlert
        isOpen={Boolean(marking)}
        onDidDismiss={() => setMarking(null)}
        header="¿Marcar como hecho?"
        message={marking ? t`Guardamos ${marking.title} con ${marking.durationMinutes} min de hoy. Puedes corregirlo o borrarlo en Sesiones recientes.` : ''}
        buttons={[
          { text: 'Cancelar', role: 'cancel' },
          { text: 'Marcar como hecho', handler: () => { if (marking && profile) onAddManualWorkout({ workoutDayId: marking.id, title: marking.title, activityType: 'strength', completedAt: new Date().toISOString(), durationMinutes: marking.durationMinutes, caloriesBurned: Math.round(marking.durationMinutes * Math.max(4, profile.weightKg * 0.075)), perceivedEffort: 6 }); } },
        ]}
      />
      <IonAlert
        isOpen={Boolean(replacement)}
        onDidDismiss={() => setReplacement(null)}
        header="Tienes un entrenamiento abierto"
        message={saved ? t`${saved.day.title} · ${formatClock(elapsedSecondsAt(saved))}. Puedes continuarlo o descartarlo para empezar otro.` : ''}
        buttons={[
          { text: 'Continuar el abierto', handler: () => { if (saved) openWorkout(resumeWorkout(saved)); } },
          { text: 'Descartar y empezar otro', role: 'destructive', handler: () => { if (replacement) { activeWorkoutRepository.clear(); beginWorkout(replacement); } } },
          { text: 'Cancelar', role: 'cancel' },
        ]}
      />
      <IonModal isOpen={Boolean(editing)} onDidDismiss={() => setEditing(null)}>
        <div className="modal-card">
          <header>
            <div>
              <p className="eyebrow">Actividad manual</p>
              <h2>Editar entrenamiento</h2>
            </div>
            <button className="icon-button" aria-label="Cerrar" onClick={() => setEditing(null)}>
              <IonIcon icon={closeOutline} />
            </button>
          </header>
          {editing && (
            <form
              className="meal-form"
              onSubmit={(event) => {
                event.preventDefault();
                onUpdateWorkout(editing.id, {
                  workoutTitle: editing.workoutTitle,
                  activityType: editing.activityType,
                  completedAt: editing.completedAt,
                  durationMinutes: editing.durationMinutes,
                  caloriesBurned: editing.caloriesBurned ?? 0,
                  perceivedEffort: editing.perceivedEffort,
                });
                setEditing(null);
              }}
            >
              <label className="field">
                <span>Actividad</span>
                <input required value={editing.workoutTitle} onChange={(event) => setEditing({ ...editing, workoutTitle: event.target.value })} />
              </label>
              <div className="form-grid">
                <label className="field">
                  <span>Tipo</span>
                  <select
                    value={editing.activityType ?? 'other'}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        activityType: event.target.value as WorkoutSession['activityType'],
                      })
                    }
                  >
                    <option value="strength">Fuerza</option>
                    <option value="cardio">Cardio</option>
                    <option value="mobility">Movilidad</option>
                    <option value="sport">Deporte</option>
                    <option value="other">Otro</option>
                  </select>
                </label>
                <label className="field">
                  <span>Fecha y hora</span>
                  <input
                    type="datetime-local"
                    value={toLocalDateTime(editing.completedAt)}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        completedAt: new Date(event.target.value).toISOString(),
                      })
                    }
                  />
                </label>
                <WorkoutNumber label="Duración (min)" value={editing.durationMinutes} min={1} onChange={(value) => setEditing({ ...editing, durationMinutes: value })} />
                <WorkoutNumber label="Calorías" value={editing.caloriesBurned ?? 0} min={0} onChange={(value) => setEditing({ ...editing, caloriesBurned: value })} />
                <WorkoutNumber label="Esfuerzo (1–10)" value={editing.perceivedEffort} min={1} max={10} onChange={(value) => setEditing({ ...editing, perceivedEffort: value })} />
              </div>
              <IonButton type="submit" expand="block" className="primary-button">
                Guardar cambios
              </IonButton>
              <IonButton
                type="button"
                expand="block"
                fill="clear"
                color="danger"
                className="record-delete-button"
                onClick={() => {
                  onDeleteWorkout(editing.id);
                  setEditing(null);
                }}
              >
                <IonIcon slot="start" icon={trashOutline} />
                Eliminar
              </IonButton>
            </form>
          )}
        </div>
      </IonModal>
      <Sheet open={adding !== null} onClose={() => setAdding(null)}>{adding === 'activity' ? <ActivityForm weightKg={profile?.weightKg ?? 70} friends={friends} onClose={() => setAdding(null)} onIntimate={log.adult ? () => setAdding(log.settings.on ? 'intimate' : 'intro') : undefined} onSave={(activity, count) => { onAddActivity(activity); setAdding(null); setMessage(count ? 'Guardado en tu historial y enviado.' : 'Actividad guardada.'); }} />
        : adding === 'intro' ? <PrivateIntro onClose={() => setAdding(null)} onStart={() => { log.set({ on: true }); setAdding('intimate'); }} /> : <IntimacyForm log={log} onClose={() => setAdding(null)} />}</Sheet>
    </IonPage>
  );
};
function WorkoutNumber({ label, value, min, max, onChange }: { label: string; value: number; min: number; max?: number; onChange(value: number): void }) {
  // Se puede borrar y volver a escribir: el límite se aplica al salir.
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" inputMode="numeric" min={min} max={max} step="1" value={text ?? value} onChange={(event) => { setText(event.target.value); if (event.target.value !== '' && Number.isFinite(Number(event.target.value))) onChange(Math.max(min, Math.min(max ?? 100000, Number(event.target.value)))); }} onBlur={() => { if (text === '') onChange(min); setText(null); }} />
    </label>
  );
}
function toLocalDateTime(value: string): string {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
export default Entrenar;
