import { useMemo, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronForward, downloadOutline, search as searchIcon } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { dateText, t, translate, uiLocale } from '@vitamate/domain';
import { addDays, between, boxOf, dayOf, loadTrend, metersBetween, packLine, periods, RUN_DISTANCES, RUN_SPORTS, RUN_TYPES, totalsOf, unpackLine, type RunActivity, type RunDistanceId, type RunType } from '@vitamate/domain/run';
import { Sheet } from '../social/Sheets';
import { Segments, SheetFrame } from '../social/ui';
import { shareFile } from '../services/share';
import { useToday } from '../state/today';
import { save, type RunRecords } from './data';
import { clock, dayText, longTime, readClock, shortDate, sportName, useFormat } from './format';
import { recordName, recordsOf, recordValue, RunRow } from './Home';
import { RunMapView } from './Map';
import { type Family } from './remote';
import { Ask, Bars, Chips, Empty, Shell, Stats, useSay } from './ui';

const FAMILIES: Array<['all' | Family, string]> = [['all', 'Todo'], ['run', 'Correr'], ['walk', 'Caminar'], ['ride', 'Bici']];
const monthName = (month: string) => dateText(new Date(`${month}-15T12:00:00`), { month: 'long', year: 'numeric' }, uiLocale());

// ---------- Historial ----------

export function HistoryPage() { return <Shell title="Historial" actions={<Link to="/vitarun/importar" className="vr-gear" aria-label="Importar y exportar"><IonIcon icon={downloadOutline} /></Link>}>{(records) => <History records={records} />}</Shell>; }
function History({ records }: { records: RunRecords }) {
  const f = useFormat(), [family, setFamily] = useState<'all' | Family>('all'), [type, setType] = useState<RunType | ''>(''), [query, setQuery] = useState(''), [most, setMost] = useState(40);
  const found = useMemo(() => { const words = query.trim().toLocaleLowerCase(); return records.activities.filter((run) => (family === 'all' || RUN_SPORTS[run.sport].family === family) && (!type || run.type === type) && (!words || [run.title, run.about, run.note, ...(run.tags ?? []), sportName(run.sport)].some((text) => text?.toLocaleLowerCase().includes(words)))); }, [records.activities, family, type, query]);
  const months = useMemo(() => { const groups = new Map<string, RunActivity[]>(); for (const run of found.slice(0, most)) { const key = dayOf(run.at).slice(0, 7); groups.set(key, [...(groups.get(key) ?? []), run]); } return [...groups]; }, [found, most]);
  if (!records.activities.length) return <Empty title="Todavía no hay actividades" text="Cuando termines la primera, aquí queda con su mapa y sus tiempos."><Link to="/vitarun/iniciar" className="pill-button is-primary">Iniciar actividad</Link></Empty>;
  return <><label className="vr-search"><IonIcon icon={searchIcon} /><input type="search" value={query} placeholder="Buscar por título, nota o etiqueta" aria-label="Buscar en tu historial" onChange={(event) => setQuery(event.target.value)} /></label>
    <Segments label="Deporte" value={family} options={FAMILIES.map(([value, label]) => ({ value, label }))} onChange={(next) => setFamily(next)} />
    <Chips label="Tipo" value={type} options={[['', 'Cualquier tipo'], ...(Object.entries(RUN_TYPES) as Array<[RunType, string]>)]} onChange={(next) => setType(next)} />
    {!found.length && <p className="vr-quiet">No hay actividades con ese filtro.</p>}
    {months.map(([month, runs]) => { const all = totalsOf(found.filter(({ at }) => dayOf(at).startsWith(month))); return <section key={month}><header className="vr-head"><h2 className="is-month">{monthName(month)}</h2><small>{f.far(all.meters, 1)} · {longTime(all.seconds)}</small></header><div className="vr-list">{runs.map((run) => <RunRow key={run.id} run={run} f={f} />)}</div></section>; })}
    {found.length > most && <button type="button" className="pill-button is-wide" onClick={() => setMost(most + 60)}>Ver más</button>}</>;
}

// ---------- Récords ----------

export function RecordsPage() { return <Shell title="Récords">{(records) => <Records records={records} />}</Shell>; }
function Records({ records }: { records: RunRecords }) {
  const f = useFormat(), list = useMemo(() => recordsOf(records), [records]), [adding, setAdding] = useState(false), [removing, setRemoving] = useState('');
  const say = { gps: 'Estimado con GPS', manual: 'Marca oficial que anotaste', verified: 'Marca verificada' };
  const groups = [list.filter(({ id }) => RUN_DISTANCES.some((item) => item.id === id)), list.filter(({ id }) => !RUN_DISTANCES.some((item) => item.id === id))];
  return <>{!list.length && <Empty title="Aquí van tus mejores marcas" text="Se calculan solas con tus corridas al aire libre. También puedes anotar los tiempos oficiales de tus carreras." />}
    {groups.map((group, index) => group.length > 0 && <section key={index}><h2>{index ? 'En una sola salida' : 'Mejores tiempos'}</h2><div className="vr-list">{group.map((record) => { const body = <><span><strong>{recordName(record.id)}</strong><small>{record.event ? <b translate="no">{record.event}</b> : say[record.proof]} · {shortDate(record.at.length === 10 ? `${record.at}T12:00:00` : record.at)}</small></span><em>{recordValue(record, f)}</em></>; return record.activity ? <Link key={record.id} to={`/vitarun/actividad/${record.activity}`} className="vr-row">{body}<IonIcon icon={chevronForward} /></Link> : <button type="button" key={record.id} className="vr-row" onClick={() => setRemoving(records.manualKeys.get(record) ?? '')}>{body}</button>; })}</div></section>)}
    {records.manual.length > 0 && <section><h2>Marcas oficiales</h2><div className="vr-list">{records.manual.map((record) => { const key = records.manualKeys.get(record)!; return <button type="button" key={key} className="vr-row" onClick={() => setRemoving(key)}><span><strong>{recordName(record.id)}</strong><small translate="no">{record.event || '—'} · {shortDate(`${record.at}T12:00:00`)}</small></span><em>{clock(record.value)}</em></button>; })}</div></section>}
    <button type="button" className="pill-button is-wide" onClick={() => setAdding(true)}>Anotar una marca oficial</button>
    <p className="vr-quiet">Los tiempos estimados salen del GPS, cuentan las pausas y dejan fuera tramos con saltos o sin señal. Pueden diferir unos segundos de una carrera medida.</p>
    <Sheet open={adding} onClose={() => setAdding(false)}><OwnRecord onClose={() => setAdding(false)} /></Sheet>
    <Ask open={Boolean(removing)} title="¿Quitar esta marca?" yes="Quitar" danger onYes={() => void save({ kind: 'record', key: removing, value: null })} onClose={() => setRemoving('')} /></>;
}
function OwnRecord({ onClose }: { onClose(): void }) {
  const today = useToday(), [id, setId] = useState<RunDistanceId>('5k'), [time, setTime] = useState(''), [at, setAt] = useState(today), [event, setEvent] = useState(''), [error, setError] = useState('');
  const submit = () => {
    const seconds = time.includes(':') ? readClock(time) : null, best = RUN_DISTANCES.find((item) => item.id === id)!.best;
    if (!seconds || seconds < best) { setError('Escribe el tiempo como minutos:segundos u horas:minutos:segundos.'); return; }
    if (!at || at > today) { setError('Revisa la fecha.'); return; }
    void save({ kind: 'record', key: `${id}-${crypto.randomUUID().slice(0, 8)}`, value: { id, seconds, at, event: event.trim() } }); onClose();
  };
  return <SheetFrame title="Marca oficial" onClose={onClose}><form onSubmit={(action) => { action.preventDefault(); submit(); }}><label className="field"><span>Distancia</span><select value={id} onChange={(change) => setId(change.target.value as RunDistanceId)}>{RUN_DISTANCES.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="field"><span>Tiempo</span><input value={time} placeholder="25:30" onChange={(change) => { setTime(change.target.value.replace(/[^\d:]/g, '')); setError(''); }} /></label><label className="field"><span>Fecha</span><input type="date" value={at} max={today} onChange={(change) => setAt(change.target.value)} /></label><label className="field"><span>Carrera (opcional)</span><input value={event} maxLength={80} onChange={(change) => setEvent(change.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="pill-button is-primary is-wide">Guardar</button></form></SheetFrame>;
}

// ---------- Rendimiento ----------

export function InsightsPage() { return <Shell title="Rendimiento">{(records) => <Insights records={records} />}</Shell>; }
type Span = 'week' | 'month' | 'year';
function Insights({ records }: { records: RunRecords }) {
  const f = useFormat(), today = useToday(), say = useSay(), [family, setFamily] = useState<'all' | Family>('run'), [by, setBy] = useState<Span>('week'), [what, setWhat] = useState<'meters' | 'seconds' | 'up' | 'count'>('meters'), [chosen, setChosen] = useState('');
  const runs = useMemo(() => records.activities.filter(({ sport }) => family === 'all' || RUN_SPORTS[sport].family === family), [records.activities, family]);
  const bars = useMemo(() => periods(runs, by, by === 'week' ? 12 : by === 'month' ? 12 : 5, today), [runs, by, today]), now = bars.at(-1)!, shown = bars.find(({ key }) => key === chosen) ?? now, place = bars.indexOf(shown), before = bars[place - 1];
  const show = (value: number) => what === 'meters' ? f.far(value, 1) : what === 'seconds' ? longTime(value) : what === 'up' ? f.climb(value) : String(value);
  const name = (key: string) => by === 'week' ? dayText(key, { day: 'numeric', month: 'numeric' }) : by === 'month' ? dateText(new Date(`${key}-15T12:00:00`), { month: 'short' }, uiLocale()).slice(0, 3) : key;
  const title = (key: string) => by === 'week' ? t`Semana del ${dayText(key, { day: 'numeric', month: 'long' })}` : by === 'month' ? monthName(key) : key;
  const trend = useMemo(() => loadTrend(records.activities, today), [records.activities, today]);
  const paces = useMemo(() => runs.filter(({ clean, summary, sport }) => clean && summary.pace && summary.meters >= 1_000 && RUN_SPORTS[sport].pace).slice(0, 30).reverse(), [runs]);
  const change = before && before.totals[what] ? (shown.totals[what] - before.totals[what]) / before.totals[what] * 100 : null, running = shown === now;
  const stats = async () => { const head = ['fecha', 'deporte', 'titulo', 'metros', 'segundos_activos', 'segundos_totales', 'ritmo_s_km', 'desnivel_m', 'pulso', 'esfuerzo', 'sensacion'], cell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`; await shareFile('vitarun-historial.csv', [head.join(','), ...records.activities.map((run) => [run.at, run.sport, cell(run.title), Math.round(run.summary.meters), Math.round(run.summary.active), Math.round(run.summary.elapsed), run.summary.pace ? Math.round(run.summary.pace) : '', run.summary.up ?? '', run.summary.hr ? Math.round(run.summary.hr) : '', run.effort ?? '', run.feel ?? ''].join(','))].join('\n')).catch(() => say(translate('No se pudo exportar.'))); };
  if (!records.activities.length) return <Empty title="Tu progreso se ve con el tiempo" text="Con unas cuantas salidas aquí aparecen tus semanas, tu carga y cómo cambia tu ritmo."><Link to="/vitarun/iniciar" className="pill-button is-primary">Iniciar actividad</Link></Empty>;
  return <><Segments label="Deporte" value={family} options={FAMILIES.map(([value, label]) => ({ value, label }))} onChange={(next) => setFamily(next)} />
    <section className="vr-card"><Chips label="Periodo" value={by} options={[['week', 'Semanas'], ['month', 'Meses'], ['year', 'Años']]} onChange={(next) => { setBy(next); setChosen(''); }} /><p className="vr-big"><small>{running ? { week: 'Esta semana', month: 'Este mes', year: 'Este año' }[by] : title(shown.key)}</small><strong>{show(shown.totals[what])}</strong>{change !== null && !running && <em>{change >= 0 ? '+' : '−'}{Math.abs(Math.round(change))} % {translate('que el periodo anterior')}</em>}</p>
      <Bars label="Por periodo" chosen={chosen || now.key} onPick={(key) => setChosen(key)} bars={bars.map(({ key, totals }) => ({ key, name: name(key), value: totals[what], now: key === now.key }))} format={show} />
      <Chips label="Qué ver" value={what} options={[['meters', 'Distancia'], ['seconds', 'Tiempo'], ['up', 'Desnivel'], ['count', 'Salidas']]} onChange={(next) => setWhat(next)} /></section>
    <section><h2>{running ? 'En este periodo' : title(shown.key)}</h2><Stats items={[['Distancia', f.far(shown.totals.meters, 1)], ['Tiempo', longTime(shown.totals.seconds)], ['Salidas', shown.totals.count], ['Días activos', shown.totals.days], ['Desnivel', f.climb(shown.totals.up)], ['Promedio por salida', shown.totals.count ? f.far(shown.totals.meters / shown.totals.count, 1) : '--']]} /></section>
    <section><h2>Carga de entrenamiento</h2><div className="vr-card"><p className="vr-big"><small>Últimos 7 días</small><strong>{trend.week || '--'}</strong>{trend.usual ? <em>{t`Tu promedio: ${Math.round(trend.usual)}`}</em> : null}</p><p className="vr-quiet">{!trend.total ? 'Sin salidas esta semana. Descansar también es parte del entrenamiento.' : !trend.rated ? 'Anota el esfuerzo de tus salidas para calcularla.' : trend.ratio === null ? 'Con dos semanas más de datos se compara con tu promedio.' : trend.ratio > 1.5 ? 'Bastante más que tu promedio. Lo prudente es que lo siguiente sea suave.' : trend.ratio < .6 ? 'Menos que tu promedio: una semana de descanso o de recuperación.' : 'Parecida a tu promedio.'}{trend.rated < trend.total && trend.rated > 0 ? ` ${t`Falta anotar el esfuerzo de ${trend.total - trend.rated} de ${trend.total} salidas.`}` : ''}</p><p className="vr-quiet">Es minutos por esfuerzo percibido (1 a 10). Describe lo que hiciste; no predice lesiones ni mide tu condición.</p></div></section>
    {paces.length >= 3 && <section><h2>Ritmo promedio</h2><div className="vr-card"><PaceDots runs={paces} /><p className="vr-quiet">{t`Tus últimas ${paces.length} salidas de más de 1 km. Entre más arriba, más rápido. Una salida suave es lenta a propósito.`}</p></div></section>}
    <button type="button" className="pill-button is-wide" onClick={() => void stats()}>Exportar mis datos en CSV</button></>;
}
function PaceDots({ runs }: { runs: RunActivity[] }) {
  const f = useFormat(), all = runs.map(({ summary }) => summary.pace!), low = Math.min(...all), high = Math.max(...all), span = Math.max(20, high - low);
  return <div className="vr-dots" role="img" aria-label={`${f.pace(high)} – ${f.pace(low)} ${f.paceUnit}`}><span>{f.pace(low)}</span><span>{f.pace(high)}</span>{runs.map((run, index) => <i key={run.id} style={{ left: `${index / Math.max(1, runs.length - 1) * 100}%`, top: `${(run.summary.pace! - low) / span * 100}%` }} />)}</div>;
}

// ---------- Mi mapa ----------

export function MyMapPage() { return <Shell title="Mi mapa deportivo">{(records) => <MyMap records={records} />}</Shell>; }
function MyMap({ records }: { records: RunRecords }) {
  const today = useToday(), [family, setFamily] = useState<'all' | Family>('all'), [span, setSpan] = useState<'30' | '365' | 'all'>('all');
  const runs = useMemo(() => { const from = span === 'all' ? '0000-01-01' : addDays(today, -Number(span)); return between(records.activities, from, today).filter(({ shape, sport }) => shape.length && (family === 'all' || RUN_SPORTS[sport].family === family)); }, [records.activities, family, span, today]);
  // Una ciudad a la vez: un viaje no deja tu barrio del tamaño de un punto.
  const places = useMemo(() => { const groups: Array<{ lat: number; lon: number; runs: RunActivity[] }> = []; for (const run of runs) { const box = boxOf(run.shape.map(unpackLine)); if (!box) continue; const at = { lat: (box.north + box.south) / 2, lon: (box.east + box.west) / 2 }, near = groups.find((group) => metersBetween(group, at) < 60_000); if (near) near.runs.push(run); else groups.push({ ...at, runs: [run] }); } return groups.sort((a, b) => b.runs.length - a.runs.length); }, [runs]);
  const [place, setPlace] = useState(0), here = places[place] ?? places[0];
  const tracks = useMemo(() => here?.runs.slice(0, 300).flatMap(({ shape }) => shape.map((line) => ({ line: packLine(unpackLine(line)), color: '#c6e372', width: 4, alpha: here.runs.length > 40 ? .35 : .55 }))) ?? [], [here]);
  return <><Segments label="Deporte" value={family} options={FAMILIES.map(([value, label]) => ({ value, label }))} onChange={(next) => setFamily(next)} /><Chips label="Periodo" value={span} options={[['30', '30 días'], ['365', 'Un año'], ['all', 'Todo']]} onChange={(next) => setSpan(next)} />
    {here ? <><RunMapView key={`${place}-${family}-${span}`} className="is-tall" tools tracks={tracks} light={false} style="muted" label="Todos tus recorridos" />{places.length > 1 && <Chips label="Lugar" value={place} options={places.slice(0, 8).map((group, index): [number, string] => [index, group.runs.length === 1 ? t`Lugar ${index + 1} · 1 salida` : t`Lugar ${index + 1} · ${group.runs.length} salidas`])} onChange={(next) => setPlace(next)} />}<p className="vr-quiet">Las calles por las que más pasas se ven más intensas. Sólo lo ves tú: no se comparte ni se junta con el de nadie.</p></> : <Empty title="Tu mapa está en blanco" text="Cada recorrido al aire libre se va dibujando aquí." />}</>;
}
