import { IonIcon } from '@ionic/react';
import { barbellOutline, calendarOutline, chevronForward, ribbonOutline } from 'ionicons/icons';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dateText, localDateKey, startOfLocalWeek, t, type WorkoutSession } from '@vitamate/domain';
import { followedPlan, formDue, planCovers, proDayId, trainingWeekOf, type PatientPlan, type ProKind, type ProMine, type TrainingPlan } from '@vitamate/domain/pro';
import { openPath } from '../services/navigate';
import { pendingProInvite, PRO_INVITE_EVENT } from './invite';
import './pro.css';

export const KIND_LABEL: Record<ProKind, string> = { nutrition: 'Nutrición', training: 'Entrenamiento' };
export const dayText = (day: string) => dateText(new Date(`${day.slice(0, 10)}T12:00:00`), { day: 'numeric', month: 'short' });

/** Quién hizo el plan que se está viendo, y hasta cuándo. Siempre arriba de un plan profesional. */
export function ManagedBanner({ plan }: { plan: PatientPlan }) {
  return <Link to={`/mis-profesionales/${plan.link}`} className="pro-banner"><i><IonIcon icon={ribbonOutline} /></i><span><small>{plan.kind === 'nutrition' ? 'Plan de tu nutriólogo' : 'Programa de tu entrenador'}</small><strong translate="no">{plan.author}</strong><small>{t`Versión ${plan.version} · desde el ${dayText(plan.starts)}`}{plan.ends ? t` hasta el ${dayText(plan.ends)}` : ''}{plan.reviewOn ? t` · revisión ${dayText(plan.reviewOn)}` : ''}</small></span><IonIcon icon={chevronForward} /></Link>;
}

/** Lo que se quiere pedir viaja en memoria: la dirección nunca lleva texto de nadie. */
let wish: { link: string; plan: string; text: string } | null = null;
export const askChange = (plan: Pick<PatientPlan, 'id' | 'link'>, text: string): void => { wish = { link: plan.link, plan: plan.id, text }; openPath(`/mis-profesionales/${plan.link}`); };
export const peekWish = (link: string) => wish?.link === link ? wish : null;
export const takeWish = (link: string) => { const mine = wish?.link === link ? wish : null; if (mine) wish = null; return mine; };

/** Cuánto espera a la persona: avisos sin leer, citas por confirmar y planes sin decidir. */
export const proPending = (mine: ProMine): number => mine.links.reduce((sum, link) => sum + link.unread, 0) + mine.plans.filter(({ state }) => state === 'offered').length + mine.appointments.filter(({ state }) => state === 'proposed').length;

/** En Hoy sólo aparece si algo espera a la persona: una invitación, un plan nuevo, un mensaje, una cita o un cuestionario. */
export function ProDoor({ mine }: { mine: ProMine }) {
  const [invited, setInvited] = useState(() => Boolean(pendingProInvite()));
  useEffect(() => { const look = () => setInvited(Boolean(pendingProInvite())); window.addEventListener(PRO_INVITE_EVENT, look); return () => window.removeEventListener(PRO_INVITE_EVENT, look); }, []);
  const today = localDateKey(), unread = mine.links.reduce((sum, link) => sum + link.unread, 0);
  const next = mine.appointments.find(({ state, starts }) => state === 'confirmed' && localDateKey(new Date(starts)) === today && Date.parse(starts) > Date.now());
  const text = invited ? 'Tienes una invitación de un profesional' : mine.plans.some(({ state }) => state === 'offered') ? 'Tienes un plan nuevo por revisar' : mine.appointments.some(({ state }) => state === 'proposed') ? 'Tienes una cita por confirmar' : next ? t`Hoy tienes cita a las ${new Date(next.starts).toTimeString().slice(0, 5)}` : unread ? unread === 1 ? 'Tienes un mensaje de tu profesional' : t`Tienes ${unread} mensajes de tus profesionales` : mine.forms.some((form) => formDue(form, today)) ? 'Cuéntale a tu profesional cómo vas' : '';
  return text ? <Link to="/mis-profesionales" className="pro-banner pro-door"><i><IonIcon icon={ribbonOutline} /></i><span><strong>{text}</strong><small>Mis profesionales</small></span><IonIcon icon={chevronForward} /></Link> : null;
}

interface ProAhead { id: string; day: string; name: string; note: string; to: string; date: boolean }
/** Citas confirmadas y sesiones asignadas con día fijo, que todavía no se hacen. */
export function proAhead(mine: ProMine, sessions: readonly WorkoutSession[], today: string): ProAhead[] {
  const list: ProAhead[] = mine.appointments.filter(({ state, ends }) => (state === 'confirmed' || state === 'proposed') && Date.parse(ends) > Date.now()).map((one) => ({ id: one.id, day: localDateKey(new Date(one.starts)), name: mine.links.find(({ id }) => id === one.link)?.pro.card.name ?? '', note: new Date(one.starts).toTimeString().slice(0, 5), to: '/mis-profesionales', date: true }));
  const plan = followedPlan(mine, 'training') as PatientPlan<TrainingPlan> | null;
  if (plan) for (const shift of [0, 7]) {
    const monday = startOfLocalWeek(new Date(`${today}T12:00:00`)); monday.setDate(monday.getDate() + shift);
    const from = localDateKey(monday), done = new Set(sessions.filter(({ completedAt }) => localDateKey(new Date(completedAt)) >= from).map(({ workoutDayId }) => workoutDayId));
    for (const one of trainingWeekOf(plan.value, plan.starts, from).days) { if (one.weekday === null || done.has(proDayId(plan.id, one.id))) continue; const at = new Date(monday); at.setDate(at.getDate() + one.weekday); const day = localDateKey(at); if (day >= today && planCovers(plan, day)) list.push({ id: `${day}-${one.id}`, day, name: one.name, note: `${one.minutes} min`, to: '/entrenar', date: false }); }
  }
  return list.sort((a, b) => a.day.localeCompare(b.day));
}
export const ProAheadList = ({ items }: { items: ProAhead[] }) => items.length ? <section className="vr-ahead"><h2>Con tus profesionales</h2>{items.slice(0, 5).map((item) => <Link key={item.id} to={item.to}><IonIcon icon={item.date ? calendarOutline : barbellOutline} /><span><strong translate="no">{item.name}</strong><small>{dateText(new Date(`${item.day}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long' })} · {item.note}</small></span><IonIcon icon={chevronForward} /></Link>)}</section> : null;
