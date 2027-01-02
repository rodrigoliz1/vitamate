import { useEffect, useState, type CSSProperties } from 'react';
import { IonContent, IonIcon, IonModal, IonPage, useIonRouter } from '@ionic/react';
import { Link } from 'react-router-dom';
import { alarmOutline, barbellOutline, calendarOutline, settingsOutline, chevronForward, closeOutline, footstepsOutline, gameControllerOutline } from 'ionicons/icons';
import { assumedDays, localDateKey, mealQuestion, movementAllowance, assessFollowUp, atTime, MEAL_LABELS, nextMeal, phraseOfDay, routineFor, trainingPending, weekDays, buildWeeklyNutritionBalance, buildWeeklyWorkoutBalance, percentage, recentSessions, sessionsThisWeek, summarizeNutritionDay, trainingWeek, type TrainingWeek, t, dateText, uiLocale } from '@vitamate/domain';
import type { CareActions } from '../care/actions';
import { TodayCare } from '../care/Habits';
import { CoinChip } from '../components/CoinChip';
import { BrandMark } from '../components/BrandMark';
import { Flame } from '../components/Medal';
import { activeWorkoutRepository } from '../data/activeWorkoutRepository';
import { TodayLesson } from '../learn/Learn';
import { LearnDoor } from '../vitalearn/Door';
import { LingoDoor } from '../vitalingo/Door';
import { RunDoor } from '../vitarun/Door';
import { SoulDoor } from '../soul/Door';
import type { AppPreferences, VitamateSnapshot } from '../data/localRepository';
import { MealCheck } from '../components/MealCheck';
import { useEngagement } from '../state/useAchievements';
import type { NativeHealthSummary } from '../services/nativeHealth';
import { WaterCard, type WaterActions } from '../components/Water';
import type { ProMine } from '@vitamate/domain/pro';
import { ProDoor } from '../pro/Managed';
import { WeekDots } from './Logros';
import './hoy.css';
import { PillDoor, type PillActions } from './Pastillero';

interface HealthAccess { summary: NativeHealthSummary | null; busy: boolean; connect(): Promise<unknown> }

const Hoy = ({ snapshot, pro, water, isPremium, onRequestPremium, health, care, onSavePreferences }: { snapshot: VitamateSnapshot; pro: ProMine; water: WaterActions & Pick<PillActions, 'logDose'>; isPremium: boolean; onRequestPremium(): void; health: HealthAccess; care: CareActions; onSavePreferences(changes: Partial<AppPreferences>): void }) => {
  const [training, setTraining] = useState(() => activeWorkoutRepository.isOpen());
  useEffect(() => activeWorkoutRepository.subscribe(() => setTraining(activeWorkoutRepository.isOpen())), []);
  const router = useIonRouter();
  const [nutritionOpen, setNutritionOpen] = useState(false);
  const { profile, nutritionTarget: target, meals } = snapshot;
  const { history, active, streak } = useEngagement(snapshot);
  if (!profile) return null;
  const totals = summarizeNutritionDay(meals);
  const sessions = sessionsThisWeek(snapshot.workoutSessions);
  const recent = recentSessions(snapshot.workoutSessions).slice(0, 3);
  const week = trainingWeek(snapshot.workoutPlan?.days ?? [], snapshot.workoutSessions);
  const planned = week.done.length + week.pending.length;
  const doneSessions = planned ? week.done.length : sessions.length;
  const targetSessions = planned || profile.weeklyTrainingDays;
  const hasTarget = target?.status === 'calculated' && target.calories !== null;
  const allowance = movementAllowance(profile, target, health.summary?.activeCaloriesToday);
  const dayCalories = hasTarget ? target.calories! + allowance : null;
  const remaining = dayCalories === null ? null : Math.max(0, dayCalories - totals.calories);
  const progress = percentage(totals.calories, dayCalories);
  const rawProgress = dayCalories === null ? 0 : Math.max(0, Math.round((totals.calories / dayCalories) * 100));
  const exceeded = rawProgress > 100;
  const weeklyNutrition = buildWeeklyNutritionBalance(meals, target, new Date(), assumedDays(history).length);
  const question = mealQuestion(history, snapshot.preferences.mealDays);
  const weeklyWorkout = buildWeeklyWorkoutBalance(profile, snapshot.workoutSessions);
  const date = dateText(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });

  // Con una sesión abierta, la barra inferior ya es el siguiente paso.
  const nextStep = training ? null : findNextStep(snapshot, history, week);

  // Progreso se abre desde el saludo: la barra inferior se queda con cinco secciones.
  const hello = <><span>Hola, {profile.preferredName}</span><IonIcon icon={chevronForward} aria-hidden="true" /></>;

  return <IonPage className="app-page"><IonContent fullscreen>
    <main className="page-shell dashboard-shell">
      <header className="app-header"><BrandMark compact /><CoinChip /><Link to="/calendario" className="header-icon" aria-label="Calendario"><IonIcon icon={calendarOutline} /></Link><Link to="/ajustes" className="header-icon" aria-label="Ajustes"><IonIcon icon={settingsOutline} /></Link><Link to="/cuenta" className="avatar-link" aria-label="Tu cuenta">{profile.preferredName.slice(0, 1).toUpperCase()}</Link></header>
      <section className="welcome-block"><p className="page-date">{date}</p><h1>{isPremium ? <Link to="/progreso" className="welcome-door" aria-label={t`Hola, ${profile.preferredName}. Ver tu progreso`}>{hello}</Link> : <button type="button" className="welcome-door" aria-label={t`Hola, ${profile.preferredName}. Ver tu progreso`} onClick={onRequestPremium}>{hello}</button>}</h1><p className="welcome-phrase">{phraseOfDay(profile.coachStyle)}</p></section>
      <Link to="/logros" className="streak-card" aria-label={t`Racha de ${streak.current} días. Ver metas y trofeos`}><Flame lit={streak.current > 0} size={46} /><span className="streak-count"><strong>{streak.current}</strong><small>{streak.current === 1 ? 'día' : 'días'}</small></span><WeekDots days={weekDays(active, streak)} /></Link>
      {nextStep && <Link to={nextStep.path} className={`next-step next-step--${nextStep.tone}`}><span><strong>{nextStep.title}</strong><small>{nextStep.body}</small></span><b>{nextStep.action}</b></Link>}
      <ProDoor mine={pro} />
      {question && <MealCheck question={question} onAnswer={() => onSavePreferences({ mealDays: [...(snapshot.preferences.mealDays ?? []), question.day].slice(-14) })} />}
      {!hasTarget && <section className="safety-notice"><strong>Objetivo nutricional pendiente</strong><p>{target?.status === 'needs_professional_review' ? 'Tu cuestionario requiere revisión profesional antes de personalizar objetivos.' : 'Falta un dato necesario para calcular tu estimación.'}</p></section>}
      <div className="dashboard-grid">
        <section className={`energy-card${isPremium ? ' energy-card--interactive' : ''}${exceeded ? ' energy-card--exceeded' : ''}`} role={isPremium ? 'button' : undefined} tabIndex={isPremium ? 0 : undefined} onClick={() => isPremium && setNutritionOpen(true)} onKeyDown={(event) => { if (isPremium && (event.key === 'Enter' || event.key === ' ')) setNutritionOpen(true); }}>
          <header className="card-head"><h2>Nutrición de hoy</h2>{isPremium && <span>Semana <IonIcon icon={chevronForward} /></span>}</header>
          <div className="energy-card__heading"><div className="calorie-value"><strong>{(hasTarget ? exceeded ? totals.calories - dayCalories! : remaining! : totals.calories).toLocaleString(uiLocale())}</strong><span>{hasTarget ? exceeded ? 'kcal de más' : 'kcal disponibles' : 'kcal consumidas'}</span>{hasTarget && <small>{totals.calories.toLocaleString(uiLocale())} de {dayCalories!.toLocaleString(uiLocale())} kcal{allowance > 0 && t` (+${allowance} por moverte)`}</small>}</div>{hasTarget && <div className="energy-ring" role="img" aria-label={t`${rawProgress}% de tu meta`} style={{ '--progress': `${progress * 3.6}deg` } as CSSProperties}><span>{rawProgress}%</span></div>}</div>
          <div className="macro-grid"><Macro label="Proteína" value={totals.proteinG} target={target?.proteinG ?? null} /><Macro label="Carbos" value={totals.carbohydratesG} target={target?.carbohydratesG ?? null} tone="peach" /><Macro label="Grasa" value={totals.fatG} target={target?.fatG ?? null} tone="navy" /></div>
        </section>
        <Link to="/entrenar" className={`week-card${week.complete ? ' week-card--done' : ''}`}>
          <header className="card-head"><h2>{week.complete ? 'Semana completada' : 'Entrenamiento semanal'}</h2><span>Ver plan <IonIcon icon={chevronForward} /></span></header>
          <strong>{doneSessions}<small> de {targetSessions} sesiones</small></strong>
          <div className="week-dots" aria-hidden="true">{Array.from({ length: Math.max(1, targetSessions) }, (_, index) => <i key={index} className={index < doneSessions ? 'is-done' : ''} />)}</div>
          <p>{week.complete ? 'Completaste todos tus entrenamientos. Lo que sigue es recuperarte bien.' : week.done.length > 0 ? week.pending.length === 1 ? t`Solo falta ${week.pending[0].title} para completar tu semana.` : t`Sigue ${week.pending[0].title}. Te faltan ${week.pending.length} para completar tu semana.` : weeklyWorkout.remainingMinutes ? t`Llevas ${weeklyWorkout.minutes} min. Te faltan ${weeklyWorkout.remainingMinutes} min esta semana.` : 'Cumpliste tu meta semanal. Lo que sigue es recuperarte bien.'}</p>
        </Link>
      </div>
      <PillDoor snapshot={snapshot} logDose={water.logDose} onOpen={() => router.push('/pastillero')} />
      <WaterCard snapshot={snapshot} actions={water} />
      <TodayCare snapshot={snapshot} actions={care} />
      {health.summary && <MovementCard summary={health.summary} sessions={snapshot.workoutSessions} allowance={allowance} busy={health.busy} onEnableWorkouts={health.connect} />}
      <section className="module-section"><h2>Más para ti</h2><div className="module-grid"><RunDoor detail="Actividades con mapa y ritmo" /><SoulDoor detail="Respira, duerme y escribe" /><LingoDoor detail="Idiomas, paso a paso" /><LearnDoor detail="Cursos cortos" /><Quick href="/recordatorios" icon={alarmOutline} label="Recordatorios" /><Quick href="/juegos" icon={gameControllerOutline} label="Juegos" /></div></section>
      <TodayLesson lessons={snapshot.lessons} />
      {recent.length > 0 && <section className="today-history"><header><h2>Entrenamientos recientes</h2><Link to="/entrenar">Ver todos</Link></header>{recent.map((session) => <article key={session.id}><IonIcon icon={session.activityType === 'cardio' ? footstepsOutline : barbellOutline} /><span><strong>{session.workoutTitle}</strong><small>{dateText(new Date(session.completedAt), { dateStyle: 'medium' })}</small></span><b>{session.durationMinutes} min{session.caloriesBurned ? t` · ${session.caloriesBurned} kcal` : ''}</b></article>)}</section>}
    </main>
  </IonContent><IonModal isOpen={nutritionOpen} onDidDismiss={() => setNutritionOpen(false)} className="balance-modal"><div className="modal-card"><header><div><p className="eyebrow">Balance semanal</p><h2>Tu margen se ajusta a tu vida</h2></div><button className="icon-button" onClick={() => setNutritionOpen(false)}><IonIcon icon={closeOutline} /></button></header>{weeklyNutrition ? <div className="weekly-balance-content"><p>No necesitas acertar cada día: la meta se evalúa de lunes a domingo. Un déficit o exceso de hoy se distribuye entre los días restantes.</p>{weeklyNutrition.assumedDays > 0 && <p className="social-note">{weeklyNutrition.assumedDays === 1 ? 'Incluye 1 día sin registros que dimos por cumplido.' : t`Incluye ${weeklyNutrition.assumedDays} días sin registros que dimos por cumplidos.`}</p>}<BalanceRow label="Calorías" consumed={weeklyNutrition.consumed.calories} target={weeklyNutrition.target.calories} balance={weeklyNutrition.balance.calories} unit="kcal" /><BalanceRow label="Proteína" consumed={Math.round(weeklyNutrition.consumed.proteinG)} target={weeklyNutrition.target.proteinG} balance={Math.round(weeklyNutrition.balance.proteinG)} unit="g" /><BalanceRow label="Carbohidratos" consumed={Math.round(weeklyNutrition.consumed.carbohydratesG)} target={weeklyNutrition.target.carbohydratesG} balance={Math.round(weeklyNutrition.balance.carbohydratesG)} unit="g" /><BalanceRow label="Grasa" consumed={Math.round(weeklyNutrition.consumed.fatG)} target={weeklyNutrition.target.fatG} balance={Math.round(weeklyNutrition.balance.fatG)} unit="g" /><div className="weekly-adjustment"><strong>Referencia para cada uno de los {weeklyNutrition.daysRemaining} días restantes</strong><span>{weeklyNutrition.suggestedDailyRemainder.calories} kcal · {weeklyNutrition.suggestedDailyRemainder.proteinG}g P · {weeklyNutrition.suggestedDailyRemainder.carbohydratesG}g C · {weeklyNutrition.suggestedDailyRemainder.fatG}g G</span><small>Es una referencia flexible, no una obligación de compensar con restricciones.</small></div></div> : <p>Completa tu perfil para calcular el balance semanal.</p>}</div></IonModal></IonPage>;
};

function MovementCard({ summary, sessions, allowance, busy, onEnableWorkouts }: { summary: NativeHealthSummary; sessions: VitamateSnapshot['workoutSessions']; allowance: number; busy: boolean; onEnableWorkouts(): Promise<unknown> }) {
  const today = localDateKey();
  const activities = sessions.filter((session) => localDateKey(new Date(session.completedAt)) === today);
  const number = (value: number | undefined) => value === undefined ? '—' : value.toLocaleString(uiLocale());
  return <section className="movement-card" aria-label="Movimiento de hoy">
    <header className="card-head"><h2>Movimiento de hoy</h2><span>Apple Health</span></header>
    <div className="movement-stats">
      <span><strong>{number(summary.stepsToday)}</strong><small>pasos</small>{summary.averageSteps7Days !== undefined && <em>Promedio {number(summary.averageSteps7Days)}</em>}</span>
      <span><strong>{number(summary.activeCaloriesToday)}</strong><small>kcal activas</small>{summary.averageActiveCalories7Days !== undefined && <em>Promedio {number(summary.averageActiveCalories7Days)}</em>}</span>
    </div>
    {activities.length > 0 && <ul>{activities.map((session) => <li key={session.id}><strong>{session.workoutTitle}</strong><span>{session.durationMinutes} min{session.caloriesBurned ? t` · ${session.caloriesBurned} kcal` : ''}</span></li>)}</ul>}
    {allowance > 0 && <p>Te moviste más de lo que tu plan ya contempla. Si tienes hambre, hoy caben {allowance} kcal más.</p>}
    {!summary.workoutsRequested && <button type="button" className="movement-enable" disabled={busy} onClick={() => void onEnableWorkouts().catch(() => undefined)}>Incluir mis entrenamientos de Salud</button>}
  </section>;
}

interface NextStep { title: string; body: string; action: string; path: string; tone: 'setup' | 'care' | 'plan' }

/** Una sola tarjeta: lo más útil en este momento, nunca una lista de pendientes. */
function findNextStep(snapshot: VitamateSnapshot, history: ReturnType<typeof useEngagement>['history'], week: TrainingWeek, now = new Date()): NextStep | null {
  const { profile } = snapshot;
  if (!profile) return null;
  if (!snapshot.preferences.routineReviewed) return { title: '¿A qué hora comes y entrenas?', body: 'Dinos tus horarios y te acompañamos a esas horas.', action: 'Elegir', path: '/ajustes', tone: 'setup' };
  const routine = routineFor(profile);
  const followUp = assessFollowUp(history, routine, now);
  if (followUp) return { title: followUp.title, body: followUp.body, action: followUp.action, path: followUp.path, tone: 'care' };
  const day = snapshot.workoutPlan?.status === 'needs_professional_review' ? undefined : week.pending[0];
  const trainingAt = atTime(now, routine.trainingTime);
  if (day && trainingPending(history, routine, now) && now.getTime() >= trainingAt.getTime() - 2 * 3_600_000) {
    return { title: t`Hoy toca ${day.title}`, body: t`${day.durationMinutes} min · ${day.exercises.length} ejercicios · ${routine.trainingTime}`, action: 'Empezar', path: `/entrenar?empezar=${encodeURIComponent(day.id)}`, tone: 'plan' };
  }
  const meal = nextMeal(history, routine, now);
  if (!meal) return null;
  const due = atTime(now, meal.time).getTime() <= now.getTime();
  return { title: due ? t`¿Ya hiciste tu ${MEAL_LABELS[meal.type].toLocaleLowerCase('es-MX')}?` : t`Sigue: ${MEAL_LABELS[meal.type].toLocaleLowerCase('es-MX')} a las ${meal.time}`, body: due ? 'El registro toma menos de un minuto.' : 'Puedes adelantar el registro.', action: 'Registrar', path: '/nutricion', tone: 'plan' };
}

function BalanceRow({ label, consumed, target, balance, unit }: { label: string; consumed: number; target: number; balance: number; unit: string }) {
  const over = balance < 0;
  return <article className={`balance-row${over ? ' is-over' : ''}`}><span><strong>{label}</strong><small>{consumed.toLocaleString(uiLocale())} / {target.toLocaleString(uiLocale())} {unit}</small></span><b>{over ? t`${Math.abs(balance).toLocaleString(uiLocale())} ${unit} excedidos` : t`${balance.toLocaleString(uiLocale())} ${unit} disponibles`}</b></article>;
}

function Macro({ label, value, target, tone = 'green' }: { label: string; value: number; target: number | null; tone?: string }) {
  return <article className={`macro-card macro-card--${tone}`}><div><span>{label}</span><strong>{Math.round(value)} g</strong></div><div className="macro-track"><span style={{ width: `${percentage(value, target)}%` }} /></div><small>{target ? t`de ${target} g` : 'Sin objetivo'}</small></article>;
}

function Quick({ href, icon, label }: { href: string; icon: string; label: string }) {
  return <Link to={href} className="quick-action"><span className="quick-action__icon"><IonIcon icon={icon} /></span><strong>{label}</strong></Link>;
}

export default Hoy;
