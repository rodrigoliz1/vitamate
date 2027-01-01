import { useMemo, useState } from 'react';
import { IonIcon, useIonRouter } from '@ionic/react';
import { barChart, calendarOutline, chevronForward, flag, footsteps, map, mapOutline, medal, moon, navigate, peopleOutline, play, radioOutline, ribbon, school, settingsOutline, shieldCheckmarkOutline, timerOutline, trophy, walk } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { t, translate } from '@vitamate/domain';
import { addDays, between, dayOf, daysBetween, goalProgress, loadTrend, periods, personalRecords, RUN_DISTANCES, RUN_SPORT_IDS, RUN_SPORTS, totalsOf, weekStart, type RunActivity, type RunRecord, type RunSportId } from '@vitamate/domain/run';
import { useToday } from '../state/today';
import { asSource, setRun, type RunRecords } from './data';
import { clock, dayText, longTime, shortDate, sportName, useFormat, type RunFormat } from './format';
import { goalText } from './Goals';
import { useLive } from './session';
import { Bars, Chips, Head, Progress, Shape, Shell, SportIcon, Stats } from './ui';

export const recordsOf = ({ activities, manual }: RunRecords): RunRecord[] => personalRecords(activities.map(asSource), manual);
export const recordName = (id: RunRecord['id']): string => translate(RUN_DISTANCES.find((item) => item.id === id)?.name ?? { longest: 'Mayor distancia', time: 'Mayor tiempo', climb: 'Mayor desnivel', pace: 'Mejor ritmo promedio' }[id as 'longest']);
export const recordValue = ({ id, value }: Pick<RunRecord, 'id' | 'value'>, f: RunFormat): string => id === 'longest' ? f.far(value) : id === 'climb' ? f.climb(value) : id === 'pace' ? `${f.pace(value)} ${f.paceUnit}` : clock(value);

export function RunRow({ run, f }: { run: RunActivity; f: RunFormat }) {
  const { summary } = run;
  return <Link to={`/vitarun/actividad/${run.id}`} className="vr-run">{run.shape.length ? <Shape lines={run.shape} /> : <span className="vr-shape is-icon"><SportIcon sport={run.sport} /></span>}
    <span><strong>{run.title}</strong><small>{sportName(run.sport)} · {shortDate(run.at)}</small><b>{summary.meters ? f.far(summary.meters) : clock(summary.active)}{summary.meters ? <i>{clock(summary.active)}</i> : null}{summary.pace ? <i>{f.rate(run.sport, summary.pace)}</i> : null}</b></span><IonIcon icon={chevronForward} /></Link>;
}
/** Próximas sesiones del plan, carreras y entrenamientos. */
export function upcoming({ plans, events }: RunRecords, today: string, days = 14): Array<{ key: string; day: string; name: string; note: string; to: string }> {
  const last = addDays(today, days);
  return [
    ...plans.filter(({ paused }) => !paused).slice(0, 1).flatMap((plan) => plan.sessions.filter(({ day, done, skipped, type }) => day >= today && day <= last && !done && !skipped && type !== 'rest').map((session) => ({ key: `${plan.id}-${session.id}`, day: session.day, name: translate(session.name), note: translate('Plan'), to: '/vitarun/planes' }))),
    ...events.filter(({ day, status }) => day >= today && day <= addDays(today, 120) && (status === 'idea' || status === 'registered')).map((event) => ({ key: event.id, day: event.day, name: event.name, note: translate('Carrera'), to: '/vitarun/eventos' })),
  ].sort((a, b) => a.day.localeCompare(b.day));
}
export const inDays = (today: string, day: string): string => { const left = daysBetween(today, day); return left === 0 ? translate('Hoy') : left === 1 ? translate('Mañana') : left < 7 ? dayText(day, { weekday: 'long' }) : dayText(day); };

const DOORS: Array<[string, string, string]> = [
  ['/vitarun/historial', 'Historial', footsteps], ['/vitarun/rendimiento', 'Rendimiento', barChart], ['/vitarun/rutas', 'Rutas', navigate], ['/vitarun/segmentos', 'Segmentos', flag],
  ['/vitarun/objetivos', 'Objetivos', ribbon], ['/vitarun/planes', 'Planes', calendarOutline], ['/vitarun/entrenamientos', 'Entrenamientos', timerOutline], ['/vitarun/eventos', 'Carreras', trophy],
  ['/vitarun/clubes', 'Clubes', peopleOutline], ['/social?ver=retos', 'Retos', medal], ['/vitarun/equipo', 'Mi equipo', walk], ['/vitarun/mapa', 'Mi mapa', map], ['/vitarun/live', 'VITA LIVE', radioOutline], ['/vitarun/privacidad', 'Privacidad', shieldCheckmarkOutline],
];

export function HomePage() {
  return <Shell title="VITARUN" back="/entrenar" actions={<Link to="/vitarun/ajustes" className="vr-gear" aria-label="Ajustes de VITARUN"><IonIcon icon={settingsOutline} /></Link>}>{(records) => <Home records={records} />}</Shell>;
}
function Home({ records }: { records: RunRecords }) {
  const router = useIonRouter(), f = useFormat(), today = useToday(), { run: live } = useLive();
  const { activities, settings, goals, events, routes, segments } = records;
  const [picking, setPicking] = useState(false);
  const family = RUN_SPORTS[settings.sport].family;
  const own = useMemo(() => activities.filter(({ sport }) => RUN_SPORTS[sport].family === family), [activities, family]);
  const week = useMemo(() => totalsOf(between(own, weekStart(today), today)), [own, today]), weeks = useMemo(() => periods(own, 'week', 8, today), [own, today]);
  const bests = useMemo(() => recordsOf(records).filter(({ id }) => ['1k', '5k', '10k', 'half', 'marathon', 'longest'].includes(id)).slice(0, 4), [records]);
  const next = upcoming(records, today).slice(0, 3), last = activities[0], tip = useMemo(() => advice(records, today), [records, today]);
  const shown = goals.filter(({ paused }) => !paused).slice(0, 2);
  const total = totalsOf(activities);
  return <>
    <section className="vr-hero">
      <div className="vr-hero-sport"><button type="button" aria-expanded={picking} onClick={() => setPicking((on) => !on)}><SportIcon sport={settings.sport} />{sportName(settings.sport)}<IonIcon icon={chevronForward} className={picking ? 'is-open' : ''} /></button></div>
      {picking && <Chips label="Deporte" value={settings.sport} options={RUN_SPORT_IDS.map((id): [RunSportId, string] => [id, RUN_SPORTS[id].name])} onChange={(sport) => { setRun({ sport }); setPicking(false); }} />}
      <p className="vr-hero-week"><b>{f.distance(week.meters, 1)}</b><span>{f.unit} esta semana</span></p>
      <p className="vr-hero-more">{week.count === 1 ? '1 salida' : t`${week.count} salidas`} · {longTime(week.seconds)}{week.up ? ` · ${f.climb(week.up)} ↑` : ''}</p>
      <button type="button" className="vr-start" onClick={() => router.push(live ? '/vitarun/en-vivo' : '/vitarun/iniciar')}><IonIcon icon={play} />{live ? 'Volver a mi actividad' : 'Iniciar actividad'}</button>
    </section>
    {!activities.length && <section className="vr-first"><h2>Tu primera salida se ve aquí</h2><p>Registra con GPS, mira tu recorrido en el mapa y tus tiempos por kilómetro. Si ya corrías con otra app, trae tus actividades.</p><Link to="/vitarun/importar" className="pill-button">Importar actividades</Link></section>}
    {last && <section><Head title="Última actividad" to="/vitarun/historial" link="Historial" /><div className="vr-list"><RunRow run={last} f={f} /></div></section>}
    {activities.length > 0 && <section><Head title="Tus semanas" to="/vitarun/rendimiento" link="Rendimiento" /><div className="vr-card"><Bars label="Distancia por semana" bars={weeks.map(({ key, totals }, index) => ({ key, name: index === weeks.length - 1 ? translate('Hoy') : dayText(key, { day: 'numeric', month: 'numeric' }), value: totals.meters, now: index === weeks.length - 1 }))} format={(value) => f.far(value, 1)} />
      <Stats items={[['En total', f.far(total.meters, 0)], ['Tiempo', longTime(total.seconds)], ['Actividades', total.count]]} /></div></section>}
    {tip && <section className="vr-tip"><p>{tip.text}</p><Link to={tip.to}>{tip.link}<IonIcon icon={chevronForward} /></Link></section>}
    <section><Head title="Objetivos" to="/vitarun/objetivos" />{shown.length ? <div className="vr-list">{shown.map((goal) => { const progress = goalProgress(goal, activities, today, events), text = goalText(goal, progress, records, f); return <Link key={goal.id} to="/vitarun/objetivos" className="vr-goal"><span><strong>{text.title}</strong><b>{text.value}</b></span><Progress ratio={progress.ratio} label={text.title} /><small>{text.note}</small></Link>; })}</div> : <p className="vr-quiet">Ponte una meta de distancia, tiempo o salidas. Los días de descanso no restan.</p>}</section>
    {next.length > 0 && <section><Head title="Lo que sigue" to="/vitarun/planes" link="Mi plan" /><div className="vr-list">{next.map(({ key, day, name, note, to }) => <Link key={key} to={to} className="vr-row"><span><strong>{name}</strong><small>{note}</small></span><em>{inDays(today, day)}</em></Link>)}</div></section>}
    {bests.length > 0 && <section><Head title="Récords" to="/vitarun/records" /><div className="vr-bests">{bests.map((record) => <Link key={record.id} to={record.activity ? `/vitarun/actividad/${record.activity}` : '/vitarun/records'}><small>{recordName(record.id)}</small><strong>{recordValue(record, f)}</strong></Link>)}</div></section>}
    {activities.length > 1 && <section><Head title="Recientes" to="/vitarun/historial" /><div className="vr-list">{activities.slice(1, 4).map((run) => <RunRow key={run.id} run={run} f={f} />)}</div></section>}
    {routes.length > 0 && <section><Head title="Rutas guardadas" to="/vitarun/rutas" /><div className="vr-rail">{routes.slice(0, 8).map((route) => <Link key={route.id} to={`/vitarun/rutas/${route.id}`}><Shape lines={[route.line]} width={132} height={88} /><strong>{route.name}</strong><small>{f.far(route.meters, 1)}</small></Link>)}</div></section>}
    {segments.some(({ favorite }) => favorite) && <section><Head title="Segmentos favoritos" to="/vitarun/segmentos" /><div className="vr-list">{segments.filter(({ favorite }) => favorite).slice(0, 3).map((segment) => <Link key={segment.id} to={`/vitarun/segmentos/${segment.id}`} className="vr-row"><span><strong>{segment.name}</strong><small>{f.stretch(segment.meters)}</small></span><em>{segment.best ? clock(segment.best) : '--'}</em></Link>)}</div></section>}
    <section><h2>Todo VITARUN</h2><nav className="vr-doors">{DOORS.map(([to, name, icon]) => <Link key={to} to={to}><IonIcon icon={icon} />{name}</Link>)}</nav></section>
    <section className="vr-list"><Link to="/vitalearn" className="vr-row"><IonIcon icon={school} /><span><strong>Aprende a entrenar mejor</strong><small>Técnica, recuperación y hábitos en VITALEARN</small></span><IonIcon icon={chevronForward} /></Link><Link to="/vitasoul/respirar" className="vr-row"><IonIcon icon={moon} /><span><strong>Baja el ritmo</strong><small>Respiración guiada en VITASOUL</small></span><IonIcon icon={chevronForward} /></Link><Link to="/vitarun/importar" className="vr-row"><IonIcon icon={mapOutline} /><span><strong>Importar y exportar</strong><small>GPX, TCX, FIT y Apple Health</small></span><IonIcon icon={chevronForward} /></Link></section>
  </>;
}
/** Un consejo sólo cuando los datos lo sostienen. Nunca empuja a hacer más. */
function advice(records: RunRecords, today: string): { text: string; to: string; link: string } | null {
  const { activities, plans } = records, last = activities[0];
  if (!last) return null;
  const trend = loadTrend(activities, today), recent = activities.slice(0, 3);
  if (recent.filter(({ feel, at }) => feel !== undefined && feel <= 2 && dayOf(at) >= addDays(today, -10)).length >= 2) return { text: translate('Anotaste que tus últimas salidas se sintieron mal. Un par de días suaves o de descanso también son entrenamiento.'), to: '/vitasoul', link: translate('Recuperarme') };
  if (trend.ratio !== null && trend.ratio > 1.5) return { text: translate('Esta semana llevas bastante más carga que tu promedio. Considera que lo que sigue sea suave.'), to: '/vitarun/rendimiento', link: translate('Ver mi carga') };
  if (!last.effort && dayOf(last.at) >= addDays(today, -2)) return { text: translate('Anota qué tan dura fue tu última salida: con eso se calcula tu carga de entrenamiento.'), to: `/vitarun/actividad/${last.id}?editar=1`, link: translate('Anotar') };
  if (!plans.length && activities.length >= 3) return { text: translate('Ya tienes historial suficiente para armar un plan que parta de lo que corres hoy.'), to: '/vitarun/planes', link: translate('Armar un plan') };
  return null;
}
