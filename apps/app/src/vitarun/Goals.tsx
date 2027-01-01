import { useMemo, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { add, chevronForward, pauseCircleOutline, playCircleOutline, trash } from 'ionicons/icons';
import { t, translate } from '@vitamate/domain';
import { addDays, goalProgress, RUN_DISTANCES, type GoalMeasure, type GoalProgress, type RunEvent, type RunGoal } from '@vitamate/domain/run';
import { Link, useIonRouterPush } from './nav';
import { Sheet } from '../social/Sheets';
import { SheetFrame } from '../social/ui';
import { useToday } from '../state/today';
import { save, type RunRecords } from './data';
import { clock, dayText, longTime, readClock, readNumber, useFormat, type RunFormat } from './format';
import { type Family } from './remote';
import { Ask, Chips, Empty, Progress, Shell } from './ui';

const PERIODS: Record<RunGoal['period'], string> = { week: 'esta semana', month: 'este mes', year: 'este año', custom: 'en tu plazo' };
const MEASURES: Array<[GoalMeasure, string]> = [['distance', 'Distancia'], ['time', 'Tiempo'], ['sessions', 'Salidas'], ['days', 'Días activos'], ['climb', 'Desnivel'], ['route', 'Repetir una ruta'], ['race', 'Terminar una carrera']];
export function goalText(goal: RunGoal, { value, done, daysLeft }: GoalProgress, records: RunRecords, f: RunFormat): { title: string; value: string; note: string } {
  const show = (amount: number) => goal.measure === 'distance' ? f.far(amount, 1) : goal.measure === 'time' ? longTime(amount) : goal.measure === 'climb' ? f.climb(amount) : goal.measure === 'days' ? amount === 1 ? translate('1 día') : t`${amount} días` : amount === 1 ? translate('1 salida') : t`${amount} salidas`;
  const name = goal.measure === 'race' ? records.events.find(({ id }) => id === goal.event)?.name ?? translate('Mi carrera') : goal.measure === 'route' ? records.routes.find(({ id }) => id === goal.route)?.name ?? translate('Mi ruta') : `${show(goal.target)} ${translate(PERIODS[goal.period])}`;
  return { title: name, value: goal.measure === 'race' ? translate(done ? 'Terminada' : 'Pendiente') : show(value), note: goal.paused ? translate('En pausa') : done ? translate('¡Cumplido!') : goal.measure === 'race' || goal.period === 'custom' || daysLeft > 0 ? daysLeft === 1 ? translate('Queda 1 día') : t`Quedan ${daysLeft} días` : translate('Último día') };
}
export function GoalsPage() { return <Shell title="Objetivos">{(records) => <Goals records={records} />}</Shell>; }
function Goals({ records }: { records: RunRecords }) {
  const f = useFormat(), today = useToday(), [editing, setEditing] = useState<RunGoal | 'new' | null>(null);
  return <>{records.goals.length ? <div className="vr-list">{records.goals.map((goal) => { const progress = goalProgress(goal, records.activities, today, records.events), text = goalText(goal, progress, records, f); return <button type="button" key={goal.id} className={`vr-goal${goal.paused ? ' is-off' : ''}`} onClick={() => setEditing(goal)}><span><strong>{text.title}</strong><b>{text.value}</b></span><Progress ratio={progress.ratio} label={text.title} /><small>{text.note}</small></button>; })}</div> : <Empty title="Ponte una meta a tu medida" text="Kilómetros, tiempo, salidas o una carrera. Puedes cambiarla, pausarla o quitarla cuando quieras." />}
    <button type="button" className="pill-button is-primary is-wide" onClick={() => setEditing('new')}><IonIcon icon={add} />Nuevo objetivo</button><p className="vr-quiet">Descansar nunca resta ni rompe nada.</p>
    <Sheet open={editing !== null} onClose={() => setEditing(null)}>{editing && <GoalForm goal={editing === 'new' ? null : editing} records={records} onClose={() => setEditing(null)} />}</Sheet></>;
}
function GoalForm({ goal, records, onClose }: { goal: RunGoal | null; records: RunRecords; onClose(): void }) {
  const f = useFormat(), today = useToday(), shown = goal ? goal.measure === 'distance' ? goal.target / f.size : goal.measure === 'time' ? goal.target / 3_600 : goal.measure === 'climb' && f.miles ? goal.target * 3.28084 : goal.target : null;
  const [measure, setMeasure] = useState<GoalMeasure>(goal?.measure ?? 'distance'), [period, setPeriod] = useState(goal?.period ?? 'week'), [amount, setAmount] = useState(shown === null ? '' : String(Math.round(shown * 10) / 10)), [family, setFamily] = useState<Family | ''>(goal?.family ?? ''), [to, setTo] = useState(goal?.to ?? addDays(today, 30)), [route, setRoute] = useState(goal?.route ?? records.routes[0]?.id ?? ''), [event, setEvent] = useState(goal?.event ?? records.events.find(({ day }) => day >= today)?.id ?? ''), [error, setError] = useState(''), [removing, setRemoving] = useState(false);
  const options = MEASURES.filter(([id]) => (id !== 'route' || records.routes.length) && (id !== 'race' || records.events.length));
  const submit = () => {
    const number = measure === 'race' ? 1 : readNumber(amount) ?? 0, target = Math.round(measure === 'distance' ? number * f.size : measure === 'time' ? number * 3_600 : measure === 'climb' && f.miles ? number / 3.28084 : number);
    if (target < 1) { setError('Escribe una meta mayor a cero.'); return; }
    if (period === 'custom' && measure !== 'race' && to <= today) { setError('Elige una fecha futura.'); return; }
    const race = records.events.find(({ id }) => id === event), custom = measure === 'race' || period === 'custom', end = measure === 'race' ? race!.day > today ? race!.day : addDays(today, 1) : to;
    void save({ kind: 'goal', key: goal?.id ?? crypto.randomUUID(), value: { id: goal?.id ?? '', measure, target, period: custom ? 'custom' : period, at: goal?.at ?? new Date().toISOString(), ...(custom ? { from: goal?.from ?? today, to: end } : {}), ...(family && measure !== 'race' ? { family } : {}), ...(measure === 'route' ? { route } : {}), ...(measure === 'race' ? { event } : {}), ...(goal?.paused ? { paused: true } : {}) } });
    onClose();
  };
  return <SheetFrame title={goal ? 'Editar objetivo' : 'Nuevo objetivo'} onClose={onClose}><form onSubmit={(action) => { action.preventDefault(); submit(); }}>
    <label className="field"><span>¿Qué quieres medir?</span><select value={measure} onChange={(change) => { setMeasure(change.target.value as GoalMeasure); setAmount(''); setError(''); }}>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    {measure === 'race' ? <label className="field"><span>Carrera</span><select value={event} onChange={(change) => setEvent(change.target.value)}>{records.events.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : <>
      <label className="field"><span>{measure === 'distance' ? t`Meta en ${f.unit}` : measure === 'time' ? 'Meta en horas' : measure === 'climb' ? t`Meta en ${f.miles ? 'ft' : 'm'}` : 'Meta'}</span><input inputMode="decimal" value={amount} onChange={(change) => { setAmount(change.target.value); setError(''); }} /></label>
      {measure === 'route' && <label className="field"><span>Ruta</span><select value={route} onChange={(change) => setRoute(change.target.value)}>{records.routes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      <fieldset><legend>Plazo</legend><Chips label="Plazo" value={period} options={[['week', 'Cada semana'], ['month', 'Cada mes'], ['year', 'Cada año'], ['custom', 'Hasta una fecha']]} onChange={(next) => setPeriod(next)} /></fieldset>
      {period === 'custom' && <label className="field"><span>Fecha límite</span><input type="date" value={to} min={addDays(today, 1)} onChange={(change) => setTo(change.target.value)} /></label>}
      {measure !== 'route' && <fieldset><legend>Cuenta</legend><Chips label="Cuenta" value={family} options={[['', 'Todo'], ['run', 'Correr'], ['walk', 'Caminar'], ['ride', 'Bici']]} onChange={(next) => setFamily(next)} /></fieldset>}</>}
    {error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="pill-button is-primary is-wide">Guardar</button>
    {goal && <div className="vr-two"><button type="button" className="pill-button" onClick={() => { void save({ kind: 'goal', key: goal.id, value: { ...goal, paused: goal.paused ? undefined : true } }); onClose(); }}><IonIcon icon={goal.paused ? playCircleOutline : pauseCircleOutline} />{goal.paused ? 'Reanudar' : 'Pausar'}</button><button type="button" className="pill-button is-danger" onClick={() => setRemoving(true)}><IonIcon icon={trash} />Quitar</button></div>}</form>
    <Ask open={removing} title="¿Quitar este objetivo?" yes="Quitar" danger onYes={() => { void save({ kind: 'goal', key: goal!.id, value: null }); onClose(); }} onClose={() => setRemoving(false)} /></SheetFrame>;
}

// ---------- Carreras ----------

const STATUS: Record<RunEvent['status'], string> = { idea: 'Me interesa', registered: 'Con inscripción', done: 'Terminada', skipped: 'No fui' };
export function EventsPage() { return <Shell title="Carreras">{(records) => <Events records={records} />}</Shell>; }
function Events({ records }: { records: RunRecords }) {
  const f = useFormat(), today = useToday(), [editing, setEditing] = useState<RunEvent | 'new' | null>(null), groups: Array<[string, RunEvent[]]> = [['Próximas', records.events.filter(({ day, status }) => day >= today && status !== 'done')], ['Pasadas', records.events.filter(({ day, status }) => day < today || status === 'done').reverse()]];
  return <>{!records.events.length && <Empty title="¿Tienes una carrera en mente?" text="Anótala con su fecha y tu tiempo objetivo. Puedes armar un plan que termine ese día." />}
    {groups.map(([title, list]) => list.length > 0 && <section key={title}><h2>{title}</h2><div className="vr-list">{list.map((event) => <button type="button" key={event.id} className="vr-row" onClick={() => setEditing(event)}><span><strong translate="no">{event.name}</strong><small>{dayText(event.day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {f.far(event.meters, 1)} · {translate(STATUS[event.status])}</small></span><em>{event.resultSeconds ? clock(event.resultSeconds) : event.targetSeconds ? clock(event.targetSeconds) : ''}</em><IonIcon icon={chevronForward} /></button>)}</div></section>)}
    <button type="button" className="pill-button is-primary is-wide" onClick={() => setEditing('new')}><IonIcon icon={add} />Agregar carrera</button><p className="vr-quiet">Las escribes tú. VITAMATE no te inscribe ni confirma fechas con el organizador.</p>
    <Sheet open={editing !== null} onClose={() => setEditing(null)}>{editing && <EventForm event={editing === 'new' ? null : editing} records={records} onClose={() => setEditing(null)} />}</Sheet></>;
}
function EventForm({ event, records, onClose }: { event: RunEvent | null; records: RunRecords; onClose(): void }) {
  const f = useFormat(), today = useToday(), push = useIonRouterPush(), [draft, setDraft] = useState({ name: event?.name ?? '', day: event?.day ?? addDays(today, 30), place: event?.place ?? '', meters: event ? String(Math.round(event.meters / f.size * 100) / 100) : '', target: event?.targetSeconds ? clock(event.targetSeconds) : '', status: event?.status ?? 'idea' as RunEvent['status'], result: event?.resultSeconds ? clock(event.resultSeconds) : '', activity: event?.activity ?? '', note: event?.note ?? '' }), [error, setError] = useState(''), [removing, setRemoving] = useState(false);
  const set = (change: Partial<typeof draft>) => { setDraft((old) => ({ ...old, ...change })); setError(''); }, near = useMemo(() => records.activities.filter(({ at }) => Math.abs(Date.parse(at) - Date.parse(`${draft.day}T12:00:00`)) < 36 * 3_600_000), [records.activities, draft.day]);
  const submit = () => {
    const meters = (readNumber(draft.meters) ?? 0) * f.size, target = draft.target ? readClock(draft.target) : null, result = draft.result ? readClock(draft.result) : null;
    if (!draft.name.trim() || !draft.day || meters < 100) { setError('Falta el nombre, la fecha o la distancia.'); return; }
    if ((draft.target && !target) || (draft.result && !result)) { setError('Escribe el tiempo como 55:00 o 1:45:00.'); return; }
    const id = event?.id ?? crypto.randomUUID();
    void save({ kind: 'event', key: id, value: { id, name: draft.name.trim(), day: draft.day, meters, status: draft.status, ...(draft.place.trim() ? { place: draft.place.trim() } : {}), ...(target ? { targetSeconds: target } : {}), ...(result ? { resultSeconds: result } : {}), ...(draft.activity ? { activity: draft.activity } : {}), ...(draft.note.trim() ? { note: draft.note.trim() } : {}) } });
    // El tiempo oficial de una distancia clásica también es una marca.
    const distance = RUN_DISTANCES.find((item) => Math.abs(item.meters - meters) / item.meters < .005);
    if (result && draft.status === 'done' && distance && result >= distance.best) void save({ kind: 'record', key: `${distance.id}-${id.slice(0, 8)}`, value: { id: distance.id, seconds: result, at: draft.day, event: draft.name.trim() } });
    onClose();
  };
  return <SheetFrame title={event ? 'Carrera' : 'Nueva carrera'} onClose={onClose}><form onSubmit={(action) => { action.preventDefault(); submit(); }}>
    <label className="field"><span>Nombre</span><input value={draft.name} maxLength={80} onChange={(change) => set({ name: change.target.value })} /></label><label className="field"><span>Fecha</span><input type="date" value={draft.day} onChange={(change) => set({ day: change.target.value })} /></label>
    <label className="field"><span>{t`Distancia en ${f.unit}`}</span><input inputMode="decimal" value={draft.meters} onChange={(change) => set({ meters: change.target.value })} /></label><div className="vr-chips">{([['5k', 5_000], ['10k', 10_000], ['Medio', 21_097.5], ['Maratón', 42_195]] as const).map(([name, meters]) => <button type="button" key={name} onClick={() => set({ meters: (meters / f.size).toFixed(2) })}>{name}</button>)}</div>
    <label className="field"><span>Lugar (opcional)</span><input value={draft.place} maxLength={120} onChange={(change) => set({ place: change.target.value })} /></label><label className="field"><span>Tiempo objetivo (opcional)</span><input value={draft.target} placeholder="55:00" onChange={(change) => set({ target: change.target.value })} /></label>
    <fieldset><legend>Estado</legend><Chips label="Estado" value={draft.status} options={Object.entries(STATUS) as Array<[RunEvent['status'], string]>} onChange={(status) => set({ status })} /></fieldset>
    {draft.status === 'done' && <><label className="field"><span>Tiempo oficial</span><input value={draft.result} placeholder="54:12" onChange={(change) => set({ result: change.target.value })} /></label>{near.length > 0 && <label className="field"><span>Actividad de ese día</span><select value={draft.activity} onChange={(change) => set({ activity: change.target.value })}><option value="">Sin elegir</option>{near.map((run) => <option key={run.id} value={run.id}>{run.title}</option>)}</select></label>}</>}
    <label className="field"><span>Notas</span><textarea rows={2} maxLength={500} value={draft.note} onChange={(change) => set({ note: change.target.value })} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="pill-button is-primary is-wide">Guardar</button>
    {event && event.day > today && <button type="button" className="pill-button is-wide" onClick={() => { onClose(); push(`/vitarun/planes?carrera=${event.id}`); }}>Armar un plan para esta carrera</button>}{event && <button type="button" className="text-button" onClick={() => setRemoving(true)}>Quitar carrera</button>}{event?.activity && <Link to={`/vitarun/actividad/${event.activity}`} className="text-button" onClick={onClose}>Ver mi actividad</Link>}</form>
    <Ask open={removing} title="¿Quitar esta carrera?" yes="Quitar" danger onYes={() => { void save({ kind: 'event', key: event!.id, value: null }); onClose(); }} onClose={() => setRemoving(false)} /></SheetFrame>;
}
