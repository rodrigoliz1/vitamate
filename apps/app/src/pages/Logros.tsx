import { LearnDoor } from '../vitalearn/Door';
import { useMemo, useState, type FormEvent } from 'react';
import { IonButton, IonContent, IonIcon, IonModal, IonPage, IonToast } from '@ionic/react';
import { Link } from 'react-router-dom';
import { addOutline, checkmark, chevronBack, closeOutline, shareOutline, shieldHalfOutline, trashOutline } from 'ionicons/icons';
import { bestLoadKg, countLabel, formatLoad, goalProgress, minimumGoalWeightKg, parseDecimal, phraseOfDay, sessionsThisWeek, weekDays, weightFromKg, weightToKg, type GoalKind, type PersonalGoal, type TrophySeries, t, translate, uiLocale } from '@vitamate/domain';
import { BrandMark } from '../components/BrandMark';
import { GOAL_KINDS, goalTitle, goalValue } from '../components/goalText';
import { Flame, Medal } from '../components/Medal';
import type { VitamateSnapshot } from '../data/localRepository';
import { shareCard, type ShareCard } from '../services/share';
import { useUnits } from '../state/units';
import { trophyText, useEngagement } from '../state/useAchievements';

interface Props {
  snapshot: VitamateSnapshot;
  onAddGoal(goal: Omit<PersonalGoal, 'id' | 'createdAt'>): void;
  onDeleteGoal(id: string): void;
}

export function WeekDots({ days }: { days: ReturnType<typeof weekDays> }) {
  const names = { active: 'con registro', protected: 'cubierto con comodín', missed: 'sin registro', pending: 'pendiente', future: '' };
  return <ol className="streak-week">{days.map((day) => <li key={day.key} className={`is-${day.state}${day.today ? ' is-today' : ''}`} aria-label={`${day.label} ${translate(names[day.state])}`}><i>{day.state === 'active' ? <IonIcon icon={checkmark} /> : day.state === 'protected' ? <IonIcon icon={shieldHalfOutline} /> : null}</i><small>{day.label}</small></li>)}</ol>;
}

const Logros = ({ snapshot, onAddGoal, onDeleteGoal }: Props) => {
  const units = useUnits();
  const profile = snapshot.profile!;
  const { history, active, streak, series, level } = useEngagement(snapshot);
  const [openSeries, setOpenSeries] = useState<TrophySeries | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [message, setMessage] = useState('');
  const share = (card: ShareCard) => void shareCard(card).catch(() => setMessage('No pudimos abrir el menú para compartir.'));

  const week = weekDays(active, streak);
  const sessions = sessionsThisWeek(snapshot.workoutSessions).length;
  const mealKeys = useMemo(() => new Set(snapshot.meals.map((meal) => new Date(meal.occurredAt).toDateString())), [snapshot.meals]);
  const mealDays = week.filter((day) => day.state !== 'future' && mealKeys.has(new Date(`${day.key}T12:00:00`).toDateString())).length;
  const phrase = phraseOfDay(profile.coachStyle);
  const amount = (item: TrophySeries, value: number) => item.id === 'volume' ? formatLoad(value, units.weight) : countLabel(value, item.unit);
  const tierOf = (item: TrophySeries) => item.tiers.filter((tier) => item.value >= tier || snapshot.engagement.trophies[`${item.id}-${tier}`]).length;
  const goals = snapshot.engagement.goals.map((goal) => ({ goal, progress: goalProgress(goal, history, streak) }));

  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell achievements-page">
    <header className="app-header"><BrandMark compact /><Link to="/hoy" className="back-link"><IonIcon icon={chevronBack} />Hoy</Link></header>

    <section className={`streak-hero${streak.current ? ' is-lit' : ''}`}>
      <Flame lit={streak.current > 0} size={92} />
      <div><h1>{streak.current}<small> {streak.current === 1 ? 'día' : 'días'} de racha</small></h1>
        <p>{streak.current === 0 ? 'Registra algo hoy y empieza una nueva.' : streak.activeToday ? 'Hoy ya cuenta. Nos vemos mañana.' : 'Registra algo hoy para conservarla.'}</p></div>
      <WeekDots days={week} />
      <footer><span>Mejor: {countLabel(streak.best, 'días')}</span><span><IonIcon icon={shieldHalfOutline} />{streak.shields ? `${streak.shields} ${translate(streak.shields === 1 ? 'comodín' : 'comodines')}` : 'Comodín cada 7 días'}</span></footer>
      {streak.current > 1 && <button type="button" className="round-share" aria-label="Compartir racha" onClick={() => share({ art: 'flame', value: t`${streak.current} días`, title: 'Mi racha en VITAMATE', detail: phrase })}><IonIcon icon={shareOutline} /></button>}
    </section>

    <blockquote className="daily-phrase"><p>{phrase}</p><button type="button" aria-label="Compartir frase" onClick={() => share({ art: 'flame', value: 'Hoy toca', title: phrase })}><IonIcon icon={shareOutline} /></button></blockquote>

    {level && <section className="level-card"><Medal icon="level" tier={Math.min(7, Math.ceil(level.number / 2))} size={56} /><div><strong>Nivel {level.number}: {level.name}</strong><Bar ratio={(level.points - level.levelStart) / (level.nextLevel - level.levelStart)} /><small>{level.nextLevel - level.points} puntos para el nivel {level.number + 1}</small></div></section>}

    <section><h2>Esta semana</h2><div className="settings-group">
      <GoalRow title="Entrenar" detail={t`${Math.min(sessions, profile.weeklyTrainingDays)} de ${profile.weeklyTrainingDays}`} ratio={sessions / profile.weeklyTrainingDays} />
      <GoalRow title="Registrar comidas" detail={t`${Math.min(mealDays, 5)} de 5 días`} ratio={mealDays / 5} />
    </div></section>

    <LearnDoor to="/vitalearn/progreso" title="VITALEARN" detail="Tus logros, niveles y progreso de estudio" />
    <section><header className="section-head"><h2>Tus metas</h2><button type="button" onClick={() => setGoalOpen(true)}><IonIcon icon={addOutline} />Nueva</button></header>
      {goals.length ? <div className="settings-group">{goals.map(({ goal, progress }) => <GoalRow key={goal.id} title={goalTitle(goal, units)} detail={progress.done ? 'Cumplida' : `${goalValue(goal, progress.value, units)}${goal.deadline ? t` · hasta el ${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(new Date(`${goal.deadline}T12:00:00`))}` : ''}`} ratio={progress.done ? 1 : progress.ratio} onDelete={() => onDeleteGoal(goal.id)} />)}</div>
        : <button type="button" className="empty-goal" onClick={() => setGoalOpen(true)}><Medal icon="goal" tier={0} size={48} /><span><strong>Ponte una meta</strong><small>Un peso en sentadilla, 12 sesiones, una racha: lo que te mueva.</small></span></button>}
    </section>

    <section><h2>Trofeos</h2><div className="trophy-grid">{series.map((item) => {
      const tier = tierOf(item);
      const next = item.tiers[tier];
      return <button type="button" key={item.id} className={tier ? 'is-earned' : ''} onClick={() => setOpenSeries(item)}>
        <Medal icon={item.id} tier={tier} size={76} /><strong>{item.name}</strong>
        <small>{next ? t`${amount(item, item.value).replace(/ \D+$/, '')} de ${amount(item, next)}` : 'Completado'}</small><Bar ratio={next ? item.value / next : 1} />
      </button>;
    })}</div></section>
  </main></IonContent>

  <IonModal isOpen={Boolean(openSeries)} onDidDismiss={() => setOpenSeries(null)}>{openSeries && <div className="modal-card trophy-detail">
    <header><div><h2>{openSeries.name}</h2></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={() => setOpenSeries(null)}><IonIcon icon={closeOutline} /></button></header>
    <p>{openSeries.hint}. Llevas {amount(openSeries, openSeries.value)}.</p>
    <ul>{openSeries.tiers.map((threshold, index) => {
      const id = `${openSeries.id}-${threshold}`;
      const earned = openSeries.value >= threshold || Boolean(snapshot.engagement.trophies[id]);
      const date = snapshot.engagement.trophies[id];
      const value = trophyText({ seriesId: openSeries.id, threshold, description: countLabel(threshold, openSeries.unit) }, units);
      return <li key={id} className={earned ? 'is-earned' : ''}><Medal icon={openSeries.id} tier={earned ? index + 1 : 0} size={52} /><span><strong>{value}</strong><small>{earned ? date ? new Intl.DateTimeFormat(uiLocale(), { dateStyle: 'medium' }).format(new Date(date)) : 'Conseguido' : 'Por conseguir'}</small></span>{earned && <button type="button" className="icon-button" aria-label={t`Compartir ${value}`} onClick={() => share({ art: { icon: openSeries.id, tier: index + 1 }, value, title: openSeries.name })}><IonIcon icon={shareOutline} /></button>}</li>;
    })}</ul>
  </div>}</IonModal>
  <IonModal isOpen={goalOpen} onDidDismiss={() => setGoalOpen(false)}><GoalForm snapshot={snapshot} onClose={() => setGoalOpen(false)} onSave={(goal) => { onAddGoal(goal); setGoalOpen(false); setMessage('Meta guardada. Te avisamos cuando la cumplas.'); }} /></IonModal>
  <IonToast isOpen={Boolean(message)} message={message} duration={2800} onDidDismiss={() => setMessage('')} /></IonPage>;
};

function Bar({ ratio }: { ratio: number }) {
  return <span className="progress-bar"><i style={{ transform: `scaleX(${Math.min(1, Math.max(0, ratio))})` }} /></span>;
}

function GoalRow({ title, detail, ratio, onDelete }: { title: string; detail: string; ratio: number; onDelete?(): void }) {
  const done = ratio >= 1;
  return <article className={`goal-row${done ? ' is-done' : ''}`}><span className="goal-check"><IonIcon icon={checkmark} /></span><div><span><strong>{title}</strong><small>{detail}</small></span><Bar ratio={ratio} /></div>{onDelete && <button type="button" className="icon-button" aria-label={t`Eliminar meta: ${title}`} onClick={onDelete}><IonIcon icon={trashOutline} /></button>}</article>;
}

const DEFAULT_TARGET: Record<GoalKind, string> = { sessions: '12', mealDays: '20', streak: '14', load: '', weight: '' };

function GoalForm({ snapshot, onSave, onClose }: { snapshot: VitamateSnapshot; onSave(goal: Omit<PersonalGoal, 'id' | 'createdAt'>): void; onClose(): void }) {
  const units = useUnits();
  const profile = snapshot.profile!;
  // Con una situación de salud marcada, el peso corporal no se vuelve un objetivo.
  const kinds = (Object.keys(GOAL_KINDS) as GoalKind[]).filter((kind) => kind !== 'weight' || !profile.safetyFlags.length);
  const exercises = useMemo(() => [...new Map((snapshot.workoutPlan?.days ?? []).flatMap((day) => day.exercises).filter((exercise) => exercise.targetReps).map((exercise) => [exercise.slug, exercise.name]))], [snapshot.workoutPlan]);
  const [kind, setKind] = useState<GoalKind>('sessions');
  const [target, setTarget] = useState(DEFAULT_TARGET.sessions);
  const [slug, setSlug] = useState(exercises[0]?.[0] ?? '');
  const [deadline, setDeadline] = useState('');
  const [error, setError] = useState('');
  const currentWeight = snapshot.weightEntries[0]?.weightKg ?? profile.weightKg;
  const best = bestLoadKg(snapshot.workoutSessions, slug);
  const measured = kind === 'load' || kind === 'weight';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = parseDecimal(target);
    if (value === null || value <= 0) return setError('Escribe un número mayor a cero.');
    if (!measured) {
      if (!Number.isInteger(value) || value > 1000) return setError('Usa un número entero de hasta 1,000.');
      return onSave({ kind, target: value, deadline: deadline || undefined });
    }
    const kg = weightToKg(value, units.weight);
    if (kind === 'load') {
      if (!slug) return setError('Elige un ejercicio.');
      if (kg <= best) return setError(t`Ya levantas ${formatLoad(best, units.weight)}. Ponte un número mayor.`);
      return onSave({ kind, target: kg, start: best, exerciseSlug: slug, exerciseName: exercises.find(([id]) => id === slug)?.[1], deadline: deadline || undefined });
    }
    const minimum = minimumGoalWeightKg(profile.heightCm);
    if (kg < minimum) return setError(t`Para tu estatura, la meta más baja que manejamos es ${weightFromKg(minimum, units.weight)} ${units.weight}.`);
    if (kg > 300) return setError('Revisa ese peso.');
    if (Math.abs(kg - currentWeight) < 0.3) return setError('Ese es casi tu peso actual.');
    return onSave({ kind, target: kg, start: currentWeight, deadline: deadline || undefined });
  };

  return <form className="modal-card goal-form" onSubmit={submit}>
    <header><div><h2>Nueva meta</h2></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></header>
    <label className="field"><span>¿Qué quieres lograr?</span><select value={kind} onChange={(event) => { const next = event.target.value as GoalKind; setKind(next); setTarget(DEFAULT_TARGET[next]); setError(''); }}>{kinds.map((item) => <option key={item} value={item}>{GOAL_KINDS[item].label}</option>)}</select><small>{GOAL_KINDS[kind].hint}</small></label>
    {kind === 'load' && <label className="field"><span>Ejercicio</span><select value={slug} onChange={(event) => setSlug(event.target.value)}>{exercises.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>{best > 0 && <small>Tu mejor marca: {formatLoad(best, units.weight)}</small>}</label>}
    <label className="field"><span>{measured ? t`Objetivo (${units.weight})` : kind === 'sessions' ? 'Sesiones' : 'Días'}</span><input inputMode={measured ? 'decimal' : 'numeric'} value={target} onChange={(event) => setTarget(event.target.value.replace(/[^\d.,]/g, '').slice(0, 6))} /></label>
    <label className="field"><span>Fecha límite (opcional)</span><input type="date" min={new Date().toISOString().slice(0, 10)} value={deadline} onChange={(event) => setDeadline(event.target.value)} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton type="submit" expand="block" className="primary-button">Guardar meta</IonButton>
  </form>;
}

export default Logros;
