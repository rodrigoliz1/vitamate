import { useEffect, useMemo, useRef, useState } from 'react';
import { IonActionSheet, IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { add, arrowUndo, brushOutline, chevronForward, ellipsisHorizontal, navigate, repeat, search as searchIcon, star, starOutline, trash } from 'ionicons/icons';
import { Link, useLocation, useParams } from 'react-router-dom';
import { t, translate } from '@vitamate/domain';
import { drawable, lengthOf, metersBetween, packLine, readRunFile, RUN_FILE_LIMIT, RUN_SPORT_IDS, RUN_SPORTS, unpackLine, writeGpx, type RunActivity, type RunRoute, type RunSportId, type Spot } from '@vitamate/domain/run';
import { Skeleton } from '../social/page';
import { Sheet } from '../social/Sheets';
import { SheetFrame } from '../social/ui';
import { errorText } from '../services/errorText';
import { shareFile } from '../services/share';
import { openTrack, save, type RunRecords } from './data';
import { clock, longTime, readNumber, useFormat } from './format';
import { RunRow } from './Home';
import { RunMapView, type MapHandle } from './Map';
import { onPhone, RunMap, type MapEvent, type Place } from './native';
import { useLive } from './session';
import { Ask, Chips, Empty, Shape, Shell, Stats, useAct, useSay, Wait } from './ui';

const SURFACES: Array<[NonNullable<RunRoute['surface']>, string]> = [['street', 'Calle'], ['dirt', 'Tierra'], ['track', 'Pista'], ['mixed', 'Mixta']];
const sports = RUN_SPORT_IDS.filter((id) => RUN_SPORTS[id].gps).map((id): [RunSportId, string] => [id, RUN_SPORTS[id].name]);
const isLoop = (line: Spot[]) => line.length > 2 && metersBetween(line[0]!, line.at(-1)!) < 60;
/** Lo que se tardó cada vez que se corrió esta ruta. */
const timesOn = (route: RunRoute, runs: RunActivity[]) => runs.filter((run) => run.route === route.id && run.summary.meters > route.meters * .9);

export function RoutesPage() { return <Shell title="Rutas">{(records) => <Routes records={records} />}</Shell>; }
function Routes({ records }: { records: RunRecords }) {
  const f = useFormat(), router = useIonRouter(), say = useSay(), input = useRef<HTMLInputElement>(null);
  const bring = async (file: File) => {
    try {
      if (file.size > RUN_FILE_LIMIT) throw new Error(translate('El archivo es demasiado grande.'));
      const read = readRunFile(file.name, new Uint8Array(await file.arrayBuffer())), line = drawable(read.line.length > 1 ? read.line : (read.track?.samples ?? []).filter((spot): spot is typeof spot & Spot => spot.lat !== undefined), 2_000), meters = lengthOf(line);
      if (meters < 50) throw new Error(translate('Este archivo no trae un recorrido.'));
      const id = crypto.randomUUID();
      await save({ kind: 'route', key: id, value: { id, name: read.name || file.name.replace(/\.\w+$/, ''), at: new Date().toISOString(), line: packLine(line), meters, stops: '', sport: read.sport ?? 'run', how: 'file', loop: isLoop(line) } });
      router.push(`/vitarun/rutas/${id}`);
    } catch (reason) { say(errorText(reason, 'No pudimos leer ese archivo.')); }
  };
  return <>{!records.routes.length && <Empty title="Guarda tus recorridos favoritos" text="Crea una ruta, tráela de un archivo GPX o hazla con una actividad que ya corriste. Después te guía mientras avanzas." />}
    {records.routes.length > 0 && <div className="vr-list">{records.routes.map((route) => <Link key={route.id} to={`/vitarun/rutas/${route.id}`} className="vr-run"><Shape lines={[route.line]} /><span><strong translate="no">{route.name}</strong><small>{RUN_SPORTS[route.sport].name}{route.loop ? ` · ${translate('Circuito')}` : ''}</small><b>{f.far(route.meters, 1)}{route.up ? <i>{f.climb(route.up)} ↑</i> : null}</b></span><IonIcon icon={route.favorite ? star : chevronForward} /></Link>)}</div>}
    <div className="vr-two"><button type="button" className="pill-button is-primary" onClick={() => router.push('/vitarun/rutas/crear')}><IonIcon icon={add} />Crear ruta</button><button type="button" className="pill-button" onClick={() => input.current?.click()}>Importar GPX</button></div>
    <input ref={input} type="file" accept=".gpx,.tcx,.fit,application/gpx+xml,application/octet-stream" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void bring(file); }} />
    <p className="vr-quiet">Tus rutas son privadas.</p></>;
}

export function RoutePage() { const { id } = useParams<{ id: string }>(), [menu, setMenu] = useState(false); return <Shell key={id} title="Ruta" back="/vitarun/rutas" actions={<button type="button" aria-label="Opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>}>{(records) => { const route = records.routes.find((item) => item.id === id); return route ? <RouteView route={route} records={records} menu={menu} onMenu={setMenu} /> : <Empty title="Esta ruta ya no está" text="Se eliminó o es de otra cuenta." />; }}</Shell>; }
function RouteView({ route, records, menu, onMenu }: { route: RunRoute; records: RunRecords; menu: boolean; onMenu(on: boolean): void }) {
  const f = useFormat(), router = useIonRouter(), say = useSay(), [removing, setRemoving] = useState(false), [naming, setNaming] = useState(false), line = useMemo(() => unpackLine(route.line), [route.line]), done = timesOn(route, records.activities), best = done.length ? Math.min(...done.map(({ summary }) => summary.active)) : null, { run } = useLive();
  const keep = (change: Partial<RunRoute>) => void save({ kind: 'route', key: route.id, value: { ...route, ...change } });
  const copy = () => { const id = crypto.randomUUID(); void save({ kind: 'route', key: id, value: { ...route, id, name: t`${route.name} (copia)`.slice(0, 80), at: new Date().toISOString(), favorite: undefined } }); router.push(`/vitarun/rutas/${id}`); };
  const pace = records.activities.filter(({ sport, clean, summary }) => clean && summary.pace && RUN_SPORTS[sport].family === RUN_SPORTS[route.sport].family).slice(0, 10).map(({ summary }) => summary.pace!).sort((a, b) => a - b).at(0);
  return <><RunMapView className="is-tall" tools tracks={[{ line: route.line, color: '#c6e372', width: 6 }]} pins={line.length > 1 ? [{ ...line.at(-1)!, kind: 'end', text: 'Final' }, { ...line[0]!, kind: 'start', text: 'Inicio' }] : []} label="Mapa de la ruta" />
    <header className="vr-title"><p>{RUN_SPORTS[route.sport].name}{route.loop ? ` · ${translate('Circuito')}` : ''}{route.surface ? ` · ${translate(SURFACES.find(([id]) => id === route.surface)![1])}` : ''}</p><h1 translate="no">{route.name}</h1>{route.note && <p className="vr-about" translate="no">{route.note}</p>}</header>
    <Stats big items={[['Distancia', f.far(route.meters)], route.up !== null && route.up !== undefined && ['Desnivel', f.climb(route.up)], pace ? ['A tu ritmo', `≈ ${longTime(route.meters / 1_000 * pace)}`] : false, best !== null && ['Tu mejor tiempo', clock(best)]]} />
    <div className="vr-two"><button type="button" className="pill-button is-primary" disabled={Boolean(run)} onClick={() => router.push(`/vitarun/iniciar?ruta=${route.id}`)}><IonIcon icon={navigate} />Seguir ruta</button><button type="button" className="pill-button" onClick={() => keep({ favorite: route.favorite ? undefined : true })}><IonIcon icon={route.favorite ? star : starOutline} />{route.favorite ? 'Favorita' : 'Marcar favorita'}</button></div>
    {done.length > 0 && <section><h2>Cuando la corriste</h2><div className="vr-list">{done.slice(0, 10).map((item) => <RunRow key={item.id} run={item} f={f} />)}</div></section>}
    {(route.up === null || route.up === undefined) && <p className="vr-quiet">El desnivel se sabrá cuando la recorras: el mapa no lo trae.</p>}
    <p className="vr-quiet">Revisa por dónde pasa antes de salir. Un mapa no sabe si una calle está cerrada, mal iluminada o es peligrosa.</p>
    <IonActionSheet isOpen={menu} onDidDismiss={() => onMenu(false)} buttons={[{ text: translate('Cambiar nombre y detalles'), handler: () => setNaming(true) }, ...(onPhone ? [{ text: translate('Editar recorrido'), handler: () => router.push(`/vitarun/rutas/crear?ruta=${route.id}`) }] : []), { text: translate('Duplicar'), handler: copy }, { text: translate('Exportar o compartir GPX'), handler: () => void shareFile(`${route.name.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 40) || 'ruta'}.gpx`, writeGpx(route.name, null, null, line, RUN_SPORTS[route.sport].family)).catch((reason) => say(errorText(reason))) }, { text: translate('Crear un segmento'), handler: () => router.push(`/vitarun/segmentos/crear?ruta=${route.id}`) }, { text: translate('Eliminar'), role: 'destructive', handler: () => setRemoving(true) }, { text: translate('Cancelar'), role: 'cancel' }]} />
    <Sheet open={naming} onClose={() => setNaming(false)}><RouteDetails route={route} onSave={(change) => { keep(change); setNaming(false); }} onClose={() => setNaming(false)} /></Sheet>
    <Ask open={removing} title="¿Eliminar esta ruta?" text="Las actividades que hiciste en ella se quedan." yes="Eliminar" danger onYes={() => { void save({ kind: 'route', key: route.id, value: null }); router.push('/vitarun/rutas', 'back', 'replace'); }} onClose={() => setRemoving(false)} /></>;
}
function RouteDetails({ route, onSave, onClose }: { route: Pick<RunRoute, 'name' | 'sport' | 'surface' | 'note'>; onSave(change: Pick<RunRoute, 'name' | 'sport' | 'surface' | 'note'>): void; onClose(): void }) {
  const [name, setName] = useState(route.name), [sport, setSport] = useState(route.sport), [surface, setSurface] = useState(route.surface ?? null), [note, setNote] = useState(route.note ?? '');
  return <SheetFrame title="Detalles de la ruta" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); onSave({ name: name.trim() || translate('Ruta'), sport, surface: surface ?? undefined, note: note.trim() || undefined }); }}><label className="field"><span>Nombre</span><input value={name} maxLength={80} autoFocus onChange={(event) => setName(event.target.value)} /></label><label className="field"><span>Deporte</span><select value={sport} onChange={(event) => setSport(event.target.value as RunSportId)}>{sports.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label><fieldset><legend>Superficie</legend><Chips label="Superficie" value={surface} options={SURFACES} onChange={(next) => setSurface(next === surface ? null : next)} /></fieldset><label className="field"><span>Nota</span><textarea rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label><button type="submit" className="pill-button is-primary is-wide">Guardar</button></form></SheetFrame>;
}

// ---------- Crear ----------

interface Draft { stops: Spot[]; legs: Spot[][]; drawn: boolean }
const EMPTY: Draft = { stops: [], legs: [], drawn: false };
const wholeOf = ({ stops, legs }: Draft): Spot[] => legs.length ? legs.flatMap((leg, index) => index ? leg.slice(1) : leg) : stops;
export function RouteEditorPage() {
  const { search } = useLocation(), from = new URLSearchParams(search);
  return <Shell title={from.get('ruta') ? 'Editar ruta' : 'Nueva ruta'} back="/vitarun/rutas" className="vr-editor">{(records) => <Start records={records} activity={from.get('actividad')} route={from.get('ruta')} />}</Shell>;
}
function Start({ records, activity, route }: { records: RunRecords; activity: string | null; route: string | null }) {
  const known = records.routes.find(({ id }) => id === route), run = records.activities.find(({ id }) => id === activity), [line, setLine] = useState<Spot[] | null>(null);
  useEffect(() => { if (!run) return; const thin = (spots: Spot[]) => setLine(drawable(spots, 2_000)); openTrack(run).then((opened) => thin((opened?.analysis.points ?? []).filter((point): point is typeof point & Spot => point.lat !== undefined)), () => thin(run.shape.flatMap(unpackLine))); }, [run?.id]);
  if (run) return line ? <FromRun run={run} line={line} /> : <Skeleton rows={2} tall />;
  if (!onPhone) return <Empty title="Dibuja rutas desde tu iPhone" text="El mapa para trazar calles está en la app de iPhone. Aquí puedes importar un GPX o convertir una actividad en ruta."><Link to="/vitarun/historial" className="pill-button">Elegir una actividad</Link></Empty>;
  return <Editor route={known} records={records} />;
}
function FromRun({ run, line }: { run: RunActivity; line: Spot[] }) {
  const router = useIonRouter(), f = useFormat(), meters = useMemo(() => lengthOf(line), [line]), [open, setOpen] = useState(true), packed = useMemo(() => packLine(line), [line]);
  return <><RunMapView className="is-tall" tracks={[{ line: packed, color: '#c6e372', width: 6 }]} /><Stats big items={[['Distancia', f.far(meters)], run.summary.up !== null && ['Desnivel', f.climb(run.summary.up)]]} /><button type="button" className="pill-button is-primary is-wide" onClick={() => setOpen(true)}>Guardar como ruta</button>
    <Sheet open={open} onClose={() => setOpen(false)}><RouteDetails route={{ name: run.title, sport: run.sport }} onClose={() => setOpen(false)} onSave={(details) => { const id = crypto.randomUUID(); void save({ kind: 'route', key: id, value: { id, ...details, at: new Date().toISOString(), line: packed, meters, up: run.summary.up, stops: '', how: 'activity', loop: isLoop(line) } }); setOpen(false); router.push(`/vitarun/rutas/${id}`, 'forward', 'replace'); }} /></Sheet></>;
}
function Editor({ route, records }: { route?: RunRoute; records: RunRecords }) {
  const f = useFormat(), router = useIonRouter(), say = useSay(), [busy, act] = useAct(), { permission } = useLive(), map = useRef<MapHandle>(null);
  const [draft, setDraft] = useState<Draft>(() => { if (!route) return EMPTY; const line = unpackLine(route.line); return { stops: [line[0]!, line.at(-1)!], legs: [line], drawn: true }; }), [past, setPast] = useState<Draft[]>([]), [streets, setStreets] = useState(true), [pencil, setPencil] = useState(false), [finding, setFinding] = useState(false), [looping, setLooping] = useState(false), [saving, setSaving] = useState(false);
  const line = useMemo(() => wholeOf(draft), [draft]), meters = useMemo(() => lengthOf(line), [line]), now = useRef(draft); now.current = draft;
  const put = (next: Draft) => { setPast((old) => [...old.slice(-40), now.current]); setDraft(next); };
  const leg = async (a: Spot, b: Spot): Promise<Spot[]> => { if (!streets) return [a, b]; const answer = await RunMap.path({ points: [[a.lat, a.lon], [b.lat, b.lon]] }); const found = unpackLine(answer.line); return found.length > 1 ? found : [a, b]; };
  const join = (spot: Spot) => act('leg', async () => { const { stops, legs, drawn } = now.current, last = stops.at(-1); if (!last) { put({ stops: [spot], legs: [], drawn }); return; } const made = await leg(last, spot).catch(() => { say(translate('No encontramos un camino a pie; lo unimos en línea recta.')); return [last, spot]; }); put({ stops: [...stops, spot], legs: [...legs, made], drawn }); });
  const event = (action: MapEvent) => {
    if (action.event === 'tap' && !pencil) void join({ lat: action.lat, lon: action.lon });
    if (action.event === 'drawn') { const drawn = drawable(unpackLine(action.line), 400); if (drawn.length < 2) return; const { stops, legs } = now.current, last = stops.at(-1); put(last ? { stops: [...stops, drawn.at(-1)!], legs: [...legs, [last, ...drawn]], drawn: true } : { stops: [drawn[0]!, drawn.at(-1)!], legs: [drawn], drawn: true }); }
    if (action.event === 'moved') { const index = Number(action.key), spot = { lat: action.lat, lon: action.lon }, { stops, legs, drawn } = now.current; if (!stops[index]) return; void act('leg', async () => { const before = index ? await leg(stops[index - 1]!, spot).catch(() => [stops[index - 1]!, spot]) : null, after = index < stops.length - 1 ? await leg(spot, stops[index + 1]!).catch(() => [spot, stops[index + 1]!]) : null; put({ stops: stops.map((item, at) => at === index ? spot : item), legs: legs.map((item, at) => at === index - 1 && before ? before : at === index && after ? after : item), drawn }); }); }
  };
  const close = () => { const { stops } = draft; if (stops.length > 1) void join(stops[0]!); };
  const turn = () => put({ stops: [...draft.stops].reverse(), legs: [...draft.legs].reverse().map((item) => [...item].reverse()), drawn: draft.drawn });
  const near = records.activities.find(({ shape }) => shape.length), centre = line[0] ?? (near ? unpackLine(near.shape[0]!)[0] : undefined);
  const [spot, setSpot] = useState<Spot | undefined>(undefined);
  const mapKey = spot ? `${spot.lat},${spot.lon}` : 'map';
  return <><p className="vr-lead">{pencil ? 'Dibuja con el dedo sobre el mapa.' : draft.stops.length ? 'Toca para agregar puntos o arrastra los que ya están.' : 'Toca el mapa donde empieza tu ruta.'}</p>
    <div className="vr-map-wrap"><RunMapView key={mapKey} ref={map} className="is-editor" tools camera={line.length > 1 && !spot ? 'fit' : 'follow'} user={permission?.location === 'granted'} {...(spot ?? centre ?? {})} tracks={line.length > 1 ? [{ line: packLine(line), color: '#c6e372', width: 6 }] : []} pins={draft.stops.map((stop, index) => ({ ...stop, kind: index ? index === draft.stops.length - 1 ? 'end' as const : 'stop' as const : 'start' as const, text: String(index + 1), key: String(index) }))} onEvent={event} />{busy && <span className="vr-map-busy"><IonSpinner /></span>}</div>
    <p className="vr-big is-row"><strong>{f.far(meters)}</strong><em>{draft.stops.length === 1 ? '1 punto' : t`${draft.stops.length} puntos`}</em></p>
    <div className="vr-tools"><button type="button" disabled={!past.length || Boolean(busy)} onClick={() => { setDraft(past.at(-1)!); setPast(past.slice(0, -1)); }}><IonIcon icon={arrowUndo} />Deshacer</button><button type="button" aria-pressed={pencil} onClick={() => { map.current?.pencil(!pencil); setPencil(!pencil); }}><IonIcon icon={brushOutline} />Dibujar</button><button type="button" disabled={draft.stops.length < 2 || Boolean(busy) || isLoop(line)} onClick={close}><IonIcon icon={repeat} />Cerrar circuito</button><button type="button" onClick={() => setFinding(true)}><IonIcon icon={searchIcon} />Buscar</button><button type="button" disabled={!draft.stops.length} onClick={() => put(EMPTY)}><IonIcon icon={trash} />Borrar</button></div>
    <Chips label="Cómo unir los puntos" value={streets ? 'calles' : 'recta'} options={[['calles', 'Por calles y senderos'], ['recta', 'En línea recta']]} onChange={(next) => setStreets(next === 'calles')} />
    <div className="vr-two"><button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => setLooping(true)}>Proponer un circuito</button><button type="button" className="pill-button" disabled={draft.stops.length < 2} onClick={turn}>Invertir sentido</button></div>
    <button type="button" className="pill-button is-primary is-wide" disabled={meters < 100 || Boolean(busy)} onClick={() => setSaving(true)}>Guardar ruta</button>
    <p className="vr-quiet">Los caminos a pie los propone Apple Maps y necesitan internet. Revisa que sean seguros y estén abiertos.</p>
    <Sheet open={finding} onClose={() => setFinding(false)}><FindPlace near={centre} onPick={(place) => { setFinding(false); setSpot({ lat: place.lat, lon: place.lon }); if (!now.current.stops.length) void join({ lat: place.lat, lon: place.lon }); }} onClose={() => setFinding(false)} /></Sheet>
    <Sheet open={looping} onClose={() => setLooping(false)}><LoopSheet onClose={() => setLooping(false)} onMake={(wanted) => { setLooping(false); const start = draft.stops[0] ?? centre; if (!start) { say(translate('Primero toca el mapa donde empieza tu ruta.')); return; } void act('loop', async () => { const made = await suggestLoop(start, wanted); put(made); }); }} /></Sheet>
    <Sheet open={saving} onClose={() => setSaving(false)}><RouteDetails route={route ?? { name: t`Ruta de ${f.far(meters, 1)}`, sport: 'run' }} onClose={() => setSaving(false)} onSave={(details) => { const id = route?.id ?? crypto.randomUUID(), kept = drawable(line, 2_000); void save({ kind: 'route', key: id, value: { ...(route ?? { at: new Date().toISOString() }), id, ...details, line: packLine(kept), meters, up: null, stops: draft.stops.length > 1 ? packLine(draft.stops.slice(0, 400)) : '', how: draft.drawn ? 'draw' : 'walk', loop: isLoop(line) } }); setSaving(false); router.push(`/vitarun/rutas/${id}`, 'forward', 'replace'); }} /></Sheet></>;
}
/** Tres puntos alrededor de la salida, unidos por calles. Con la primera distancia real se corrige el tamaño. */
async function suggestLoop(start: Spot, wanted: number): Promise<Draft> {
  const heading = Math.random() * Math.PI * 2; let size = wanted / 7.6, best: Draft | null = null, off = Infinity;
  for (let turn = 0; turn < 3; turn += 1) {
    const at = (angle: number, far: number): Spot => ({ lat: start.lat + Math.cos(angle) * far / 111_320, lon: start.lon + Math.sin(angle) * far / (111_320 * Math.cos(start.lat * Math.PI / 180)) });
    const stops = [start, at(heading - .8, size * 1.4), at(heading, size * 2), at(heading + .8, size * 1.4), start];
    const legs: Spot[][] = [];
    for (let index = 1; index < stops.length; index += 1) { const a = legs.at(-1)?.at(-1) ?? stops[index - 1]!, b = stops[index]!, { line } = await RunMap.path({ points: [[a.lat, a.lon], [b.lat, b.lon]] }); legs.push(unpackLine(line)); }
    const made: Draft = { stops: [legs[0]![0]!, ...legs.map((leg) => leg.at(-1)!)], legs, drawn: false }, meters = lengthOf(wholeOf(made));
    if (Math.abs(meters - wanted) < off) { off = Math.abs(meters - wanted); best = made; }
    if (off < wanted * .1) break;
    size *= Math.max(.5, Math.min(1.8, wanted / meters));
  }
  return best!;
}
function LoopSheet({ onMake, onClose }: { onMake(meters: number): void; onClose(): void }) {
  const f = useFormat(), [text, setText] = useState('5'), meters = (readNumber(text) ?? 0) * f.size;
  return <SheetFrame title="Proponer un circuito" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); if (meters >= 1_000 && meters <= 60_000) onMake(meters); }}><p>Sale y termina en tu punto de inicio, por calles y senderos. La distancia queda aproximada.</p><label className="field"><span>{t`Distancia en ${f.unit}`}</span><input inputMode="decimal" value={text} onChange={(event) => setText(event.target.value)} /></label><div className="vr-chips">{[3, 5, 8, 10, 15].map((value) => <button type="button" key={value} onClick={() => setText(String(value))}>{value} {f.unit}</button>)}</div><button type="submit" className="pill-button is-primary is-wide" disabled={meters < 1_000 || meters > 60_000}>Proponer</button></form></SheetFrame>;
}
function FindPlace({ near, onPick, onClose }: { near?: Spot; onPick(place: Place): void; onClose(): void }) {
  const [query, setQuery] = useState(''), [items, setItems] = useState<Place[] | null>(null), [busy, act] = useAct();
  return <SheetFrame title="Buscar un lugar" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); if (query.trim()) void act('find', async () => { setItems((await RunMap.search({ query: query.trim(), ...(near ?? {}) })).items); }); }}><label className="field"><span>Calle, parque o lugar</span><input type="search" value={query} autoFocus onChange={(event) => setQuery(event.target.value)} /></label><button type="submit" className="pill-button is-primary is-wide" disabled={Boolean(busy)}><Wait busy={Boolean(busy)}>Buscar</Wait></button></form>{items && (items.length ? <div className="vr-pick">{items.map((place, index) => <button type="button" key={index} onClick={() => onPick(place)}><strong translate="no">{place.name}</strong><small translate="no">{place.detail}</small></button>)}</div> : <p className="vr-quiet">No encontramos ese lugar.</p>)}</SheetFrame>;
}
