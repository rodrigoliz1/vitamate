import { useEffect, useMemo, useRef, useState } from 'react';
import { IonActionSheet, IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { addCircleOutline, chatbubbleEllipses, checkmarkCircle, chevronForward, createOutline, ellipsisHorizontal, heart, medal, shareOutline, trash } from 'ionicons/icons';
import { Link, useLocation, useParams } from 'react-router-dom';
import { t, translate } from '@vitamate/domain';
import { halves, HR_ZONES, packLine, RUN_FEELS, RUN_SPORTS, RUN_SPORT_IDS, RUN_TYPES, seriesOf, splitsBy, splitsByLap, writeGpx, writeTcx, zoneTimes, loadOf, type RunActivity, type RunAnalysis, type RunPoint, type RunSplit, type RunSportId, type RunTrack, type RunType, type SeriesKey } from '@vitamate/domain/run';
import { LoadError, Skeleton } from '../social/page';
import { Sheet } from '../social/Sheets';
import { PhotoSourceSheet, Segments, SheetFrame } from '../social/ui';
import { errorText } from '../services/errorText';
import { prepareFoodPhoto } from '../services/imageCompression';
import { pickNativePhoto, type NativePhotoSource } from '../services/nativeCamera';
import { shareFile } from '../services/share';
import { workoutHaptics } from '../services/workoutActivity';
import { addPhoto, addRun, dropPhoto, dropRun, edit, openTrack, readRunPhoto, type RunRecords } from './data';
import { beats, cadence, clock, hourText, MILE, readNumber, shortDate, sportName, useFormat, type RunFormat } from './format';
import { countRun, recordsIn, toHealth, uncountRun } from './finish';
import { Legend, pinsOf, RunMapView, tracksOf, type MapHandle, type Paint } from './Map';
import { onPhone, VitaRun } from './native';
import { recordName, recordValue } from './Home';
import { Ask, Chart, Chips, Empty, Progress, Shell, SportIcon, Stats, Toggle, useAct, useRunApp, useSay, type ChartPoint } from './ui';

export function ActivityPage() {
  const { id } = useParams<{ id: string }>(), [menu, setMenu] = useState(false);
  return <Shell key={id} title="Actividad" back="/vitarun/historial" actions={<button type="button" aria-label="Opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>}>{(records) => { const run = records.activities.find((item) => item.id === id); return run ? <Activity run={run} records={records} menu={menu} onMenu={setMenu} /> : <Empty title="Ya no está aquí" text="Esta actividad se eliminó o es de otra cuenta."><Link to="/vitarun/historial" className="pill-button">Ver mi historial</Link></Empty>; }}</Shell>;
}
type Opened = { track: RunTrack; analysis: RunAnalysis };
/** El recorrido completo de una actividad: se abre sólo cuando hace falta. */
export function useTrack(run: RunActivity | undefined): { data: Opened | null; failed: string; retry(): void } {
  const { weightKg } = useRunApp(), [data, setData] = useState<Opened | null>(null), [failed, setFailed] = useState(''), [turn, setTurn] = useState(0);
  const id = run?.id, sport = run?.sport;
  const ref = useRef(run); ref.current = run;
  useEffect(() => { let gone = false; setFailed(''); if (ref.current?.hasTrack) openTrack(ref.current, weightKg).then((value) => { if (!gone) setData(value); }, (reason) => { if (!gone) setFailed(errorText(reason, 'El recorrido está en tu cuenta. Conéctate a internet para verlo.')); }); return () => { gone = true; }; }, [id, sport, weightKg, turn]);
  return { data, failed, retry: () => setTurn((count) => count + 1) };
}
type Tab = 'resumen' | 'analisis' | 'tramos';

function Activity({ run, records, menu, onMenu }: { run: RunActivity; records: RunRecords; menu: boolean; onMenu(open: boolean): void }) {
  const f = useFormat(), router = useIonRouter(), say = useSay(), { search } = useLocation(), { data, failed, retry } = useTrack(run);
  const fresh = new URLSearchParams(search).has('nueva');
  const [tab, setTab] = useState<Tab>('resumen'), [editing, setEditing] = useState(() => new URLSearchParams(search).has('editar')), [removing, setRemoving] = useState(false), [full, setFull] = useState(false), [paint, setPaint] = useState<Paint>('plain'), [at, setAt] = useState<number | null>(null);
  const map = useRef<MapHandle>(null), { summary } = run, info = RUN_SPORTS[run.sport], points = data?.analysis.points;
  const won = useMemo(() => recordsIn(run), [run, records.activities, records.manual]);
  const tracks = useMemo(() => points ? tracksOf(points, paint, packLine) : run.shape.map((line) => ({ line })), [points, paint, run.shape]), pins = useMemo(() => points ? pinsOf(points, f.size) : [], [points, f.size]);
  const pick = (index: number | null) => { setAt(index); const point = index === null ? undefined : points?.[index]; map.current?.cursor(point?.lat === undefined ? null : { lat: point.lat, lon: point.lon! }); };
  const hasHr = summary.hr !== null, hasAlt = summary.altMax !== null;
  const share = () => router.push(`/vitarun/compartir/${run.id}`);
  const files = async (kind: 'gpx' | 'tcx') => { if (!data) { say(translate('El recorrido todavía no está listo.')); return; } const name = `vitarun-${run.at.slice(0, 10)}.${kind}`; await shareFile(name, kind === 'gpx' ? writeGpx(run.title, data.track, run.at, [], info.family) : writeTcx(data.track, run.at, summary.meters, info.family, distanceIn(data.analysis.points))).catch((reason) => say(errorText(reason))); };
  const painting = run.shape.length > 0 && points && <div className="vr-paint"><Chips label="Color del recorrido" value={paint} options={[['plain', 'Recorrido'], ['pace', info.pace ? 'Ritmo' : 'Velocidad'], ...(hasAlt ? [['alt', 'Altura']] as const : []), ...(hasHr ? [['hr', 'Pulso']] as const : [])]} onChange={(next) => setPaint(next)} /><Legend paint={paint} /></div>;
  return <>
    {run.shape.length > 0 && <div className={`vr-map-wrap${full ? ' is-full' : tab === 'analisis' && data ? ' is-following' : ''}`}><RunMapView ref={map} tools full={full} onFull={() => setFull(!full)} tracks={tracks} pins={pins} room={[36, 28, 36, 28]} label="Mapa de tu recorrido" />{full && painting}</div>}
    {!full && painting}
    <header className="vr-title"><p><SportIcon sport={run.sport} />{sportName(run.sport)} · {shortDate(run.at)}, {hourText(run.at)}</p><h1>{run.title}</h1>{run.about && <p className="vr-about">{run.about}</p>}
      <div className="vr-tags">{run.type && <span>{RUN_TYPES[run.type]}</span>}{run.goal && <span className={run.goal.met ? 'is-met' : ''}>{run.goal.met ? 'Objetivo cumplido' : 'Objetivo sin completar'}</span>}{run.workout && <span>{translate(run.workout)}</span>}{run.tags?.map((tag) => <span key={tag} translate="no">{tag}</span>)}</div></header>
    {won.length > 0 && <section className="vr-won"><IonIcon icon={medal} /><div><strong>{won.length === 1 ? 'Nuevo récord personal' : t`${won.length} récords personales`}</strong>{won.slice(0, 4).map((record) => <p key={record.id}><b>{recordName(record.id)}</b> {recordValue(record, f)}{record.previous !== null ? <small>{t`antes ${recordValue({ id: record.id, value: record.previous }, f)}`}</small> : null}</p>)}</div></section>}
    <div className="vr-two"><button type="button" className="pill-button is-primary" onClick={share}><IonIcon icon={shareOutline} />Compartir</button><button type="button" className="pill-button" onClick={() => setEditing(true)}><IonIcon icon={createOutline} />{fresh && !run.effort ? '¿Cómo te fue?' : 'Editar'}</button></div>
    {run.hasTrack && <Segments label="Secciones" value={tab} options={[{ value: 'resumen', label: 'Resumen' }, { value: 'analisis', label: 'Análisis' }, { value: 'tramos', label: 'Tramos' }]} onChange={(next) => setTab(next)} />}
    {records.settings.coach && <Link className="vr-row vr-ask" to={`/coach?draft=${encodeURIComponent(t`Analiza mi actividad del ${shortDate(run.at)} y compárala con mis cinco anteriores.`)}`}><IonIcon icon={chatbubbleEllipses} /><span><strong>Preguntar a VITACOACH</strong><small>Compara esta actividad con las anteriores</small></span><IonIcon icon={chevronForward} /></Link>}
    {failed && <LoadError text={failed} onRetry={retry} />}
    {tab === 'resumen' && <Summary run={run} records={records} f={f} points={points} />}
    {tab !== 'resumen' && !failed && (data ? tab === 'analisis' ? <Analysis run={run} data={data} f={f} at={at} onAt={pick} maxHr={records.settings.maxHr} /> : <Splits run={run} data={data} f={f} usual={records.settings.split} /> : <Skeleton rows={3} tall />)}
    <Sheet open={editing} onClose={() => setEditing(false)}><EditRun run={run} records={records} onClose={() => setEditing(false)} /></Sheet>
    <IonActionSheet isOpen={menu} onDidDismiss={() => onMenu(false)} buttons={[
      { text: translate('Editar'), handler: () => setEditing(true) }, { text: translate('Compartir'), handler: share },
      ...(run.shape.length ? [{ text: translate('Crear una ruta con este recorrido'), handler: () => router.push(`/vitarun/rutas/crear?actividad=${run.id}`) }, { text: translate('Crear un segmento'), handler: () => router.push(`/vitarun/segmentos/crear?actividad=${run.id}`) }] : []),
      ...(run.hasTrack ? [{ text: translate('Exportar GPX'), handler: () => void files('gpx') }, { text: translate('Exportar TCX'), handler: () => void files('tcx') }] : []),
      ...(onPhone && run.source === 'phone' && !run.healthId && data ? [{ text: translate('Guardar en Apple Health'), handler: () => void VitaRun.healthAsk({ write: true }).then(() => toHealth(run, data.track, !run.clean && !info.gps)).then(() => say(translate('Guardada en Apple Health.')), (reason) => say(errorText(reason))) }] : []),
      { text: translate('Eliminar'), role: 'destructive', icon: trash, handler: () => setRemoving(true) }, { text: translate('Cancelar'), role: 'cancel' }]} />
    <Ask open={removing} title="¿Eliminar esta actividad?" text={run.healthId && run.source === 'phone' ? 'Se borra de VITAMATE y de Apple Health, con su recorrido y sus fotos. No se puede recuperar. Si la publicaste, la publicación se queda hasta que la borres.' : 'Se borra con su recorrido y sus fotos. No se puede recuperar. Si la publicaste, la publicación se queda hasta que la borres.'} yes="Eliminar" danger onClose={() => setRemoving(false)} onYes={() => { if (run.counted) void uncountRun(run).catch(() => undefined); if (run.healthId && run.source === 'phone' && onPhone) void VitaRun.healthDelete({ id: run.healthId }).catch(() => undefined); void dropRun(run).then(() => router.push('/vitarun/historial', 'back', 'replace')); }} />
  </>;
}
const distanceIn = (points: readonly RunPoint[]) => { let index = 0; return (at: number) => { while (index + 1 < points.length && points[index + 1]!.t <= at) index += 1; return points[index]?.d ?? 0; }; };

function Summary({ run, records, f, points }: { run: RunActivity; records: RunRecords; f: RunFormat; points?: RunPoint[] }) {
  const { summary } = run, info = RUN_SPORTS[run.sport], gear = records.gear.find(({ id }) => id === run.gear), route = records.routes.find(({ id }) => id === run.route), load = loadOf(run);
  const pair = useMemo(() => points && info.gps ? halves(points) : null, [points, info.gps]);
  return <div className="vr-tab">
    <Stats big items={[summary.meters > 0 && ['Distancia', f.far(summary.meters)], ['Tiempo', clock(summary.active)], info.pace ? ['Ritmo promedio', f.pace(summary.pace), f.paceUnit] : ['Velocidad promedio', f.speed(summary.speed), f.speedUnit]]} />
    <Stats items={[['Tiempo total', clock(summary.elapsed)], summary.paused > 0 && ['En pausa', clock(summary.paused)], ['En movimiento', clock(summary.moving)], summary.bestPace !== null && ['Mejor kilómetro', info.pace ? f.pace(summary.bestPace) : f.speed(1_000 / summary.bestPace), info.pace ? f.paceUnit : f.speedUnit], summary.maxSpeed !== null && !info.pace && ['Velocidad máxima', f.speed(summary.maxSpeed), f.speedUnit],
      summary.up !== null && ['Desnivel positivo', f.climb(summary.up)], summary.down !== null && ['Desnivel negativo', f.climb(summary.down)], summary.altMax !== null && ['Altura máxima', f.climb(summary.altMax)], summary.altMin !== null && ['Altura mínima', f.climb(summary.altMin)], summary.hr !== null && ['Pulso promedio', beats(summary.hr)], summary.hrMax !== null && ['Pulso máximo', beats(summary.hrMax)], summary.cad !== null && ['Cadencia', cadence(summary.cad, info.foot)], summary.pow !== null && ['Potencia', `${Math.round(summary.pow)} W`], summary.kcal !== null && ['Calorías', `≈ ${Math.round(summary.kcal)} kcal`], summary.variation !== null && ['Variación de ritmo', `${summary.variation.toFixed(0)} %`], load !== null && ['Carga', load]]} />
    {pair && pair[0].pace && pair[1].pace && <section><h2>Mitades</h2><div className="vr-card vr-halves">{pair.map((half, index) => <p key={index}><span>{index ? 'Segunda' : 'Primera'}</span><b>{f.rate(run.sport, half.pace)}</b></p>)}<small>{Math.abs(pair[1].pace - pair[0].pace) < 3 ? 'Mantuviste el mismo ritmo.' : pair[1].pace < pair[0].pace ? 'La segunda mitad fue más rápida.' : 'La segunda mitad fue más lenta.'}</small></div></section>}
    {run.efforts.length > 0 && <section><h2>Mejores esfuerzos</h2><div className="vr-list">{run.efforts.map(({ id, seconds }) => <p key={id} className="vr-row"><span><strong>{recordName(id)}</strong></span><em>{clock(seconds)}</em></p>)}</div><p className="vr-quiet">Calculados con el GPS, incluyendo pausas. No son marcas oficiales.</p></section>}
    <Photos run={run} />
    {(run.feel || run.effort || run.note || gear || route) && <section><h2>Tus notas</h2><div className="vr-list">{run.feel && <p className="vr-row"><span><strong>Sensación</strong></span><em>{RUN_FEELS[run.feel - 1]}</em></p>}{run.effort && <p className="vr-row"><span><strong>Esfuerzo</strong></span><em>{run.effort}/10</em></p>}{gear && <Link className="vr-row" to="/vitarun/equipo"><span><strong>{gear.kind === 'bike' ? 'Bicicleta' : 'Calzado'}</strong></span><em translate="no">{[gear.brand, gear.model].filter(Boolean).join(' ')}</em></Link>}{route && <Link className="vr-row" to={`/vitarun/rutas/${route.id}`}><span><strong>Ruta</strong></span><em translate="no">{route.name}</em></Link>}{run.note && <p className="vr-note" translate="no">{run.note}</p>}</div><p className="vr-quiet">Esto sólo lo ves tú.</p></section>}
    <Counting run={run} records={records} />
    {!run.clean && run.source !== 'manual' && <p className="vr-quiet">{info.gps ? 'El GPS tuvo saltos o huecos, así que esta actividad no cuenta para récords.' : 'En interiores la distancia es aproximada, así que no cuenta para récords.'}</p>}
    {summary.gapMeters > 50 && <p className="vr-quiet">{t`${f.far(summary.gapMeters)} se midieron en línea recta porque no había señal.`}</p>}
    <p className="vr-quiet">{{ phone: 'Registrada con tu teléfono.', watch: 'Registrada con tu Apple Watch.', health: 'Importada de Apple Health.', file: 'Importada de un archivo.', manual: 'Anotada a mano.' }[run.source]} {summary.kcal !== null ? 'Las calorías son una estimación con tu peso.' : ''}</p>
  </div>;
}
function Photos({ run }: { run: RunActivity }) {
  const [asking, setAsking] = useState(false), [busy, act] = useAct(), input = useRef<HTMLInputElement>(null), photos = run.photos ?? [], [removing, setRemoving] = useState('');
  const add = (image: string) => act('photo', async () => { const key = await addPhoto({ kind: 'activity', key: run.id }, image); edit(run, { photos: [...photos, key] }); });
  const pick = async (source: NativePhotoSource) => { const uri = await pickNativePhoto(source).catch(() => null); if (uri) void add(await prepareFoodPhoto(await (await fetch(uri)).blob(), 1_600)); };
  return <section><h2>Fotos</h2><div className="vr-photos">{photos.map((key) => <RunPhoto key={key} id={key} onClick={() => setRemoving(key)} />)}{photos.length < 4 && <button type="button" className="vr-add" disabled={Boolean(busy)} onClick={() => onPhone ? setAsking(true) : input.current?.click()}>{busy ? <IonSpinner /> : <IonIcon icon={addCircleOutline} />}Agregar</button>}</div><p className="vr-quiet">Son privadas. Sólo se comparten si tú las eliges.</p>
    <input ref={input} type="file" accept="image/*" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void act('photo', async () => { const image = await prepareFoodPhoto(file, 1_600), key = await addPhoto({ kind: 'activity', key: run.id }, image); edit(run, { photos: [...photos, key] }); }); }} />
    <PhotoSourceSheet isOpen={asking} onClose={() => setAsking(false)} onPick={(source) => void pick(source)} />
    <Ask open={Boolean(removing)} title="¿Quitar esta foto?" yes="Quitar" danger onYes={() => { edit(run, { photos: photos.filter((key) => key !== removing) }); void dropPhoto(removing); }} onClose={() => setRemoving('')} /></section>;
}
export function RunPhoto({ id, onClick }: { id: string; onClick?(): void }) { const [url, setUrl] = useState<string | null>(null); useEffect(() => { let gone = false; void readRunPhoto(id).then((value) => { if (!gone) setUrl(value); }); return () => { gone = true; }; }, [id]); return <button type="button" className="vr-photo" aria-label="Foto de la actividad" onClick={onClick}>{url && <img src={url} alt="" />}</button>; }

/** Que cuente o no en lo que se compara con otras personas. */
function Counting({ run, records }: { run: RunActivity; records: RunRecords }) {
  const { userId } = useRunApp(), [busy, act] = useAct(), named = (id: string) => records.segments.find((segment) => segment.id === id);
  if (!userId || !run.clean || (run.source !== 'phone' && run.source !== 'watch')) return null;
  return <section><h2>Clubes, retos y segmentos</h2><div className="settings-group"><Toggle label="Contar esta actividad" hint="Comparte distancia, tiempo y desnivel con tus clubes y retos, y tus tiempos en segmentos. Nunca tu recorrido." on={Boolean(run.counted)} disabled={Boolean(busy)} onChange={(on) => void act('count', async () => { if (on) await countRun(run); else await uncountRun(run); }, on ? 'Ya cuenta.' : 'Dejó de contar.')} /></div>
    {run.segments?.length ? <div className="vr-list">{run.segments.map(({ id, seconds }) => <Link key={id} to={`/vitarun/segmentos/${id}`} className="vr-row"><IonIcon icon={checkmarkCircle} /><span><strong>{named(id)?.name ?? 'Segmento'}</strong></span><em>{clock(seconds)}</em><IonIcon icon={chevronForward} /></Link>)}</div> : null}</section>;
}

// ---------- Análisis ----------

function Analysis({ run, data, f, at, onAt, maxHr }: { run: RunActivity; data: Opened; f: RunFormat; at: number | null; onAt(index: number | null): void; maxHr?: number }) {
  const [by, setBy] = useState<'d' | 'active'>('d'), { points } = data.analysis, { summary } = run, info = RUN_SPORTS[run.sport], meters = points.some(({ d }) => d > 0), axis = meters ? by : 'active';
  const series = useMemo(() => (['pace', 'speed', 'alt', 'hr', 'cad', 'pow'] as SeriesKey[]).filter((key) => key === 'pace' ? info.pace && meters : key === 'speed' ? !info.pace && meters : true).map((key) => ({ key, points: seriesOf(points, key, axis) as ChartPoint[] })).filter((item) => item.points.filter(({ y }) => y !== null).length > 3), [points, axis, info.pace, meters]);
  const zones = useMemo(() => maxHr && summary.hr ? zoneTimes(points, maxHr) : null, [points, maxHr, summary.hr]), most = zones ? Math.max(...zones, 1) : 1;
  const look: Record<SeriesKey, { name: string; color: string; show(value: number): string; average: number | null }> = {
    pace: { name: 'Ritmo', color: '#8fb62a', show: (value) => `${f.pace(value)} ${f.paceUnit}`, average: summary.pace }, speed: { name: 'Velocidad', color: '#8fb62a', show: (value) => `${f.speed(value)} ${f.speedUnit}`, average: summary.speed }, alt: { name: 'Altura', color: '#9a8f7a', show: f.climb, average: null },
    hr: { name: 'Pulso', color: '#e0574a', show: (value) => beats(value), average: summary.hr }, cad: { name: 'Cadencia', color: '#4f8fd0', show: (value) => cadence(value, info.foot), average: summary.cad }, pow: { name: 'Potencia', color: '#a070c8', show: (value) => `${Math.round(value)} W`, average: summary.pow },
  };
  const point = at === null ? null : points[at];
  return <div className="vr-tab">
    {meters && <Chips label="Ver por" value={by} options={[['d', 'Por distancia'], ['active', 'Por tiempo']]} onChange={(next) => setBy(next)} />}
    <p className="vr-at" role="status">{point ? [meters && f.far(point.d), clock(point.active), info.pace ? point.speed && point.speed > .4 && f.rate(run.sport, 1_000 / point.speed) : point.speed !== undefined && `${f.speed(point.speed)} ${f.speedUnit}`, point.alt !== undefined && f.climb(point.alt), point.hr && beats(point.hr)].filter(Boolean).join(' · ') : 'Desliza sobre una gráfica para ver ese momento en el mapa.'}</p>
    {series.map(({ key, points: dots }) => <Chart key={key} label={look[key].name} color={look[key].color} points={dots} flip={key === 'pace'} format={look[key].show} formatX={(x) => axis === 'd' ? f.far(x, 1) : clock(x)} at={at} average={look[key].average} onPick={(dot) => onAt(dot?.index ?? null)} />)}
    {!series.length && <p className="vr-quiet">Esta actividad no trae datos para graficar.</p>}
    {zones ? <section><h2>Zonas de pulso</h2><div className="vr-zones">{zones.map((seconds, index) => <p key={index}><span>Z{index + 1}<small>{Math.round(HR_ZONES[index]! * maxHr!)}+ {translate('ppm')}</small></span><Progress ratio={seconds / most} label={`Z${index + 1}`} /><b>{clock(seconds)}</b></p>)}</div><p className="vr-quiet">Por porcentaje del pulso máximo que escribiste en Ajustes. Son una referencia, no un diagnóstico.</p></section> : summary.hr !== null && <p className="vr-quiet"><IonIcon icon={heart} /> Escribe tu pulso máximo en <Link to="/vitarun/ajustes">Ajustes de VITARUN</Link> para ver tus zonas.</p>}
  </div>;
}
function Splits({ run, data, f, usual }: { run: RunActivity; data: Opened; f: RunFormat; usual: number }) {
  const { points } = data.analysis, laps = data.track.laps.length > 0, [size, setSize] = useState<'km' | 'mi' | 'laps' | 'own'>(laps && run.workout ? 'laps' : f.miles ? 'mi' : 'km'), [own, setOwn] = useState(String(Math.round(usual)));
  const meters = size === 'km' ? 1_000 : size === 'mi' ? MILE : Math.max(50, Math.min(100_000, readNumber(own) ?? 0));
  const rows = useMemo(() => size === 'laps' ? splitsByLap(points, data.track.laps, data.track) : splitsBy(points, meters, data.analysis.summary.active), [points, size, meters, data]);
  const whole = rows.filter(({ partial, pace }) => !partial && pace), fast = Math.min(...whole.map(({ pace }) => pace!)), slow = Math.max(...whole.map(({ pace }) => pace!)), ratio = (row: RunSplit) => row.pace ? .35 + .65 * (slow === fast ? 1 : Math.max(0, Math.min(1, (slow - row.pace) / (slow - fast)))) : 0;
  const has = (key: 'hr' | 'cad' | 'pow') => rows.some((row) => row[key] !== undefined);
  return <div className="vr-tab"><Chips label="Tramos de" value={size} options={[['km', '1 km'], ['mi', '1 milla'], ...(laps ? [['laps', 'Mis vueltas']] as const : []), ['own', 'Otra distancia']]} onChange={(next) => setSize(next)} />
    {size === 'own' && <label className="field"><span>Metros por tramo</span><input inputMode="numeric" value={own} onChange={(event) => setOwn(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>}
    {rows.length ? <div className="vr-splits" role="table" aria-label="Tramos"><div role="row"><span role="columnheader">#</span><span role="columnheader">{RUN_SPORTS[run.sport].pace ? 'Ritmo' : 'Velocidad'}</span><span role="columnheader" /><span role="columnheader">Tiempo</span>{has('hr') ? <span role="columnheader">ppm</span> : <span role="columnheader">Desnivel</span>}</div>
      {rows.slice(0, 400).map((row, index) => <div role="row" key={index} className={!row.partial && row.pace === fast && whole.length > 1 ? 'is-best' : ''}><span role="cell">{row.partial || size === 'laps' ? f.distance(row.meters) : index + 1}</span><b role="cell">{RUN_SPORTS[run.sport].pace ? f.pace(row.pace) : f.speed(row.pace ? 1_000 / row.pace : null)}</b><span role="cell"><i style={{ transform: `scaleX(${ratio(row)})` }} /></span><span role="cell">{clock(Math.round(row.seconds))}</span>{has('hr') ? <span role="cell">{row.hr ? Math.round(row.hr) : '--'}</span> : <span role="cell">{row.up || row.down ? `+${Math.round(row.up)} −${Math.round(row.down)}` : '--'}</span>}</div>)}</div> : <p className="vr-quiet">No hay suficiente distancia para dividirla en tramos.</p>}
    {run.efforts.length > 0 && <p className="vr-quiet">Los tramos usan tiempo activo: las pausas no cuentan.</p>}</div>;
}

// ---------- Editar ----------

export function EditRun({ run, records, onClose }: { run: RunActivity; records: RunRecords; onClose(): void }) {
  const f = useFormat(), [draft, setDraft] = useState({ title: run.title, about: run.about ?? '', note: run.note ?? '', feel: run.feel ?? null, effort: run.effort ?? null, type: run.type ?? null, gear: run.gear ?? '', tags: (run.tags ?? []).join(', '), sport: run.sport, meters: run.summary.meters ? (run.summary.meters / f.size).toFixed(2) : '' });
  const { weightKg } = useRunApp(), [busy, act] = useAct(), set = (change: Partial<typeof draft>) => setDraft((old) => ({ ...old, ...change }));
  const family = RUN_SPORTS[draft.sport].family, sports = RUN_SPORT_IDS.filter((id) => RUN_SPORTS[id].gps === RUN_SPORTS[run.sport].gps), typed = !RUN_SPORTS[run.sport].gps, gear = records.gear.filter(({ retired, id, kind }) => (!retired || id === run.gear) && (kind === 'bike') === (family === 'ride'));
  const save = () => act('save', async () => {
    const change: Partial<RunActivity> = { title: draft.title.trim() || run.title, about: draft.about.trim() || undefined, note: draft.note.trim() || undefined, feel: draft.feel ?? undefined, effort: draft.effort ?? undefined, type: draft.type ?? undefined, gear: draft.gear || undefined, tags: draft.tags.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 8) };
    const meters = typed ? (readNumber(draft.meters) ?? 0) * f.size : run.summary.meters, moved = typed && Math.abs(meters - run.summary.meters) > 10;
    if (moved && (meters < 50 || meters > 300_000)) throw new Error(translate('Revisa la distancia.'));
    // Otro deporte o distancia cambia las cuentas: se calculan de nuevo con el mismo recorrido.
    if (draft.sport !== run.sport || moved) {
      if (run.counted) await uncountRun(run);
      const opened = run.hasTrack ? await openTrack(run, weightKg) : null;
      if (opened) { const { id, at, source, healthId, photos, route, workout, plan, goal } = run; await addRun({ id, at, source, sport: draft.sport, title: change.title!, track: opened.track, weightKg, ...(moved || (typed && !run.clean) ? { typedMeters: meters } : {}), more: { ...change, healthId, photos, route, workout, plan, goal } }); } else edit(run, { ...change, sport: draft.sport, summary: { ...run.summary, meters, pace: meters ? run.summary.active / meters * 1_000 : null, speed: run.summary.active ? meters / run.summary.active : 0 } });
    } else edit(run, change);
    workoutHaptics.done(); onClose();
  });
  return <SheetFrame title="Tu actividad" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <label className="field"><span>Título</span><input value={draft.title} maxLength={80} onChange={(event) => set({ title: event.target.value })} /></label>
    <fieldset><legend>¿Cómo te sentiste?</legend><Chips label="Sensación" value={draft.feel} options={RUN_FEELS.map((name, index): [number, string] => [index + 1, name])} onChange={(feel) => set({ feel: feel === draft.feel ? null : feel })} /></fieldset>
    <label className="field vr-effort"><span>Esfuerzo {draft.effort ? <b>{draft.effort}/10 · {draft.effort <= 2 ? 'Muy suave' : draft.effort <= 4 ? 'Suave' : draft.effort <= 6 ? 'Moderado' : draft.effort <= 8 ? 'Duro' : 'Máximo'}</b> : <b>Sin anotar</b>}</span><input type="range" min={1} max={10} value={draft.effort ?? 5} className={draft.effort ? '' : 'is-empty'} aria-valuetext={draft.effort ? `${draft.effort}/10` : 'Sin anotar'} onPointerDown={() => { if (!draft.effort) set({ effort: 5 }); }} onChange={(event) => set({ effort: Number(event.target.value) })} /></label>
    <fieldset><legend>Tipo</legend><Chips label="Tipo" value={draft.type} options={(Object.entries(RUN_TYPES) as Array<[RunType, string]>)} onChange={(type) => set({ type: type === draft.type ? null : type })} /></fieldset>
    {gear.length > 0 && <label className="field"><span>{family === 'ride' ? 'Bicicleta' : 'Calzado'}</span><select value={draft.gear} onChange={(event) => set({ gear: event.target.value })}><option value="">Sin elegir</option>{gear.map((item) => <option key={item.id} value={item.id}>{[item.brand, item.model].filter(Boolean).join(' ')}</option>)}</select></label>}
    <label className="field"><span>Deporte</span><select value={draft.sport} onChange={(event) => set({ sport: event.target.value as RunSportId })}>{sports.map((id) => <option key={id} value={id}>{RUN_SPORTS[id].name}</option>)}</select></label>
    {typed && <label className="field"><span>{t`Distancia en ${f.unit}`}</span><input inputMode="decimal" value={draft.meters} onChange={(event) => set({ meters: event.target.value })} /></label>}
    <label className="field"><span>Descripción</span><textarea rows={2} maxLength={1_000} value={draft.about} onChange={(event) => set({ about: event.target.value })} /></label>
    <label className="field"><span>Nota privada</span><textarea rows={2} maxLength={2_000} value={draft.note} onChange={(event) => set({ note: event.target.value })} /></label>
    <label className="field"><span>Etiquetas, separadas por comas</span><input value={draft.tags} maxLength={160} onChange={(event) => set({ tags: event.target.value })} /></label>
    <button type="submit" className="pill-button is-primary is-wide" disabled={Boolean(busy)}>{busy ? <IonSpinner /> : 'Guardar'}</button></form></SheetFrame>;
}
