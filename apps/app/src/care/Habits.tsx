import { useState } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonModal, IonPage, useIonRouter } from '@ionic/react';
import { addOutline, checkmark, chevronForward, createOutline, ellipsisHorizontal, leafOutline, lockClosedOutline, pauseOutline } from 'ionicons/icons';
import { habitAdvice, habitStatus, localDateKey, quitName, quitStats, strengthLabel, t, uiLocale, type Habit, type HabitLog, type HabitSize, type Quit, type QuitEvent } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { workoutHaptics } from '../services/workoutActivity';
import { useToday } from '../state/today';
import { NavBar, useToast } from '../social/page';
import { burst, centerOf, Ring, Segments } from '../social/ui';
import { HABIT_ART, type CareActions } from './actions';
import { HabitForm } from './HabitForm';
import { QuitForm } from './QuitForm';

const initialOf = (day: string) => new Intl.DateTimeFormat(uiLocale(), { weekday: 'narrow' }).format(new Date(`${day}T12:00:00`)).toUpperCase();

/** Un toque marca la versión completa; el botón chico, la mínima. Tocar otra vez la quita. */
export function HabitCard({ habit, logs, actions, compact, onMenu, onMessage }: { habit: Habit; logs: HabitLog[]; actions: CareActions; compact?: boolean; onMenu?(): void; onMessage?(text: string): void }) {
  const today = useToday();
  const status = habitStatus(habit, logs);
  const advice = compact ? null : habitAdvice(habit, logs);
  const mark = (size: HabitSize, target: Element) => {
    const next = status.size === size ? null : size;
    if (next && next !== 'rest') { workoutHaptics.done(); burst(centerOf(target), checkmark, '#afd83a'); } else workoutHaptics.tap();
    actions.logHabit(habit.id, today, next);
    if (next === 'tiny') onMessage?.('También cuenta. Mañana vas otra vez.');
  };
  const done = status.size === 'full' || status.size === 'tiny';
  return <article className={`habit-card${done ? ' is-done' : ''}${compact ? ' is-compact' : ''}`}>
    <div className="habit-main"><i className={`habit-icon tone-${habit.tone}`}><IonIcon icon={HABIT_ART[habit.icon] ?? HABIT_ART.sparkles} /></i>
      <span><strong translate="no">{habit.name}</strong><small>{status.size === 'tiny' ? 'Hecho en pequeño' : status.size === 'full' ? 'Hecho' : status.size === 'rest' ? 'Hoy en pausa' : !status.due ? 'Hoy no toca' : status.comeback ? 'Que no sean dos veces seguidas' : habit.cue ? t`Después de que ${habit.cue}` : <span translate="no">{habit.full}</span>}</small></span>
      <button type="button" className="habit-check" aria-pressed={done} aria-label={done ? t`Quitar la marca de ${habit.name}` : t`Marcar ${habit.name}`} onClick={(event) => mark(done ? status.size! : 'full', event.currentTarget)}><IonIcon icon={checkmark} /></button></div>
    {!done && status.size !== 'rest' && (status.due || !compact) && <button type="button" className="habit-tiny" onClick={(event) => mark('tiny', event.currentTarget)}><IonIcon icon={leafOutline} /><span>Hoy en pequeño:</span> <b translate="no">{habit.tiny}</b></button>}
    {!compact && <footer><Ring ratio={status.strength / 100} size={46} stroke={5}><b>{status.strength}</b></Ring><span><strong>{strengthLabel(status.strength)}</strong><small>{status.done === 1 ? '1 vez' : t`${status.done} veces`}</small></span>
      <ol className="habit-week">{status.week.map(({ day, due, size }) => <li key={day} className={size ? `is-${size}` : due && day !== today ? 'is-missed' : due ? 'is-open' : ''}><i /><small translate="no">{initialOf(day)}</small></li>)}</ol>
      {onMenu && <button type="button" className="habit-menu" aria-label={t`Opciones de ${habit.name}`} onClick={onMenu}><IonIcon icon={ellipsisHorizontal} /></button>}</footer>}
    {advice && <div className="habit-advice"><p>{advice === 'shrink' ? 'Estas dos semanas costó. No es falta de voluntad: hazlo más pequeño o cámbialo de momento.' : 'Llevas dos semanas muy firmes. Si quieres, sube un poco la versión completa.'}</p><div><button type="button" className="pill-button is-primary" onClick={() => { actions.saveHabit({ ...habit, reviewedOn: today }); onMenu?.(); }}>Ajustar</button><button type="button" className="pill-button" onClick={() => actions.saveHabit({ ...habit, reviewedOn: today })}>Así está bien</button></div></div>}
  </article>;
}

export function QuitRow({ quit, events, onOpen }: { quit: Quit; events: QuitEvent[]; onOpen(): void }) {
  const stats = quitStats(quit, events);
  return <button type="button" className="quit-row" onClick={onOpen}><Ring ratio={stats.started ? stats.nextMilestone ? stats.days / stats.nextMilestone : 1 : 0} size={58} stroke={5}><b>{stats.days}</b></Ring><span><strong>{quit.name ? <span translate="no">{quit.name}</span> : quitName(quit)}</strong><small>{!stats.started ? t`Empieza el ${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' }).format(new Date(quit.startAt))}` : t`${stats.goodDays} de ${stats.totalDays} días a tu favor`}</small></span><IonIcon icon={chevronForward} /></button>;
}

export function HabitsPage({ snapshot, actions, initial }: { snapshot: VitamateSnapshot; actions: CareActions; initial?: 'build' | 'quit' }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const today = useToday();
  const [tab, setTab] = useState<'build' | 'quit'>(initial ?? (!snapshot.habits.length && snapshot.quits.length ? 'quit' : 'build'));
  const [form, setForm] = useState<{ habit: Habit | null } | null>(null);
  const [menu, setMenu] = useState<Habit | null>(null);
  const [quitting, setQuitting] = useState(false);
  const habits = snapshot.habits.filter(({ archivedAt }) => !archivedAt);
  const quits = snapshot.quits.filter(({ endedAt }) => !endedAt);
  const due = habits.filter((habit) => habitStatus(habit, snapshot.habitLogs).due);
  const rest = habits.filter((habit) => !due.includes(habit));
  const card = (habit: Habit) => <HabitCard key={habit.id} habit={habit} logs={snapshot.habitLogs} actions={actions} onMenu={() => setMenu(habit)} onMessage={say} />;
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page care-page">
    <NavBar title="Hábitos" back="/hoy"><button type="button" aria-label={tab === 'build' ? 'Nuevo hábito' : 'Dejar algo'} onClick={() => tab === 'build' ? setForm({ habit: null }) : setQuitting(true)}><IonIcon icon={addOutline} /></button></NavBar>
    <Segments<'build' | 'quit'> label="Hábitos" value={tab} onChange={setTab} options={[{ value: 'build', label: 'Formar' }, { value: 'quit', label: 'Dejar algo' }]} />
    {tab === 'build' ? habits.length ? <>
      {due.length > 0 && <section>{due.map(card)}</section>}
      {rest.length > 0 && <section><h2>Hoy no toca</h2>{rest.map(card)}</section>}
      <p className="social-note">El número es qué tan arraigado está. Sube cada vez que cumples y un día perdido casi no lo mueve. En promedio, un hábito tarda unos 66 días en salir solo.</p></>
      : <section className="care-empty"><i className="habit-icon tone-0"><IonIcon icon={leafOutline} /></i><h2>Que salga sin pensarlo</h2><p>Elige algo pequeño, pégalo a algo que ya haces y márcalo. Si fallas un día, no pierdes lo avanzado.</p><button type="button" className="pill-button is-primary" onClick={() => setForm({ habit: null })}>Crear mi primer hábito</button></section>
      : quits.length ? <><section className="quit-list">{quits.map((quit) => <QuitRow key={quit.id} quit={quit} events={snapshot.quitEvents} onOpen={() => router.push(`/habitos/dejar/${quit.id}`)} />)}</section><p className="social-note"><IonIcon icon={lockClosedOutline} /> Privado. Nada de esto aparece en Social.</p></>
        : <section className="care-empty"><i className="habit-icon tone-4"><IonIcon icon={lockClosedOutline} /></i><h2>Dejar algo, con compañía</h2><p>Cigarro, alcohol, apuestas, el teléfono: lo que sea. Hacemos un plan, te acompañamos cuando lleguen las ganas y un tropiezo no borra tu avance.</p><p>Es privado y nunca aparece en Social.</p><button type="button" className="pill-button is-primary" onClick={() => setQuitting(true)}>Hacer mi plan</button></section>}
  </main></IonContent>
    <IonModal isOpen={Boolean(form)} onDidDismiss={() => setForm(null)}>{form && <HabitForm habit={form.habit} onClose={() => setForm(null)} onSave={(habit) => { actions.saveHabit(habit); setForm(null); say(form.habit ? 'Hábito guardado.' : 'Listo. Hoy es el día uno.'); }} onDelete={form.habit ? () => { actions.deleteHabit(form.habit!.id); setForm(null); say('Hábito eliminado.'); } : undefined} />}</IonModal>
    <IonModal isOpen={quitting} onDidDismiss={() => setQuitting(false)}>{quitting && <QuitForm quit={null} onClose={() => setQuitting(false)} onSave={(quit) => { actions.saveQuit(quit); setQuitting(false); router.push(`/habitos/dejar/${quit.id}`); }} />}</IonModal>
    <IonActionSheet isOpen={Boolean(menu)} header={menu?.name} onDidDismiss={() => setMenu(null)} buttons={[
      { text: 'Editar', icon: createOutline, handler: () => { const habit = menu; window.setTimeout(() => setForm({ habit }), 320); } },
      { text: 'Hoy en pausa', icon: pauseOutline, handler: () => { if (menu) { actions.logHabit(menu.id, localDateKey(), 'rest'); say('En pausa por hoy. No afecta tu avance.'); } } },
      { text: 'Cancelar', role: 'cancel' }]} />{toast}<span hidden>{today}</span></IonPage>;
}

/** Lo de hoy, listo para marcar sin salir del inicio. */
export function TodayCare({ snapshot, actions }: { snapshot: VitamateSnapshot; actions: CareActions }) {
  const router = useIonRouter();
  const habits = snapshot.habits.filter((habit) => !habit.archivedAt && habitStatus(habit, snapshot.habitLogs).due);
  const quits = snapshot.quits.filter(({ endedAt }) => !endedAt);
  const none = !snapshot.habits.length && !quits.length;
  return <section className="today-care"><header className="care-head"><h2>Hábitos</h2>{!none && <button type="button" onClick={() => router.push('/habitos')}>Ver todos</button>}</header>
    {none ? <button type="button" className="quit-row" onClick={() => router.push('/habitos')}><i className="habit-icon tone-0"><IonIcon icon={leafOutline} /></i><span><strong>Forma un hábito o deja un vicio</strong><small>Paso a paso y sin empezar de cero.</small></span><IonIcon icon={chevronForward} /></button>
      : <>{habits.map((habit) => <HabitCard compact key={habit.id} habit={habit} logs={snapshot.habitLogs} actions={actions} />)}
        {quits.map((quit) => <QuitRow key={quit.id} quit={quit.openNotices ? quit : { ...quit, name: t`Mi avance` }} events={snapshot.quitEvents} onOpen={() => router.push(`/habitos/dejar/${quit.id}`)} />)}</>}</section>;
}
