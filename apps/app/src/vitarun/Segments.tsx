import { useCallback, useEffect, useMemo, useState } from 'react';
import { IonActionSheet, IonIcon, useIonRouter } from '@ionic/react';
import { chevronForward, ellipsisHorizontal, star, starOutline } from 'ionicons/icons';
import { Link, useLocation, useParams } from 'react-router-dom';
import { t, translate } from '@vitamate/domain';
import { drawable, lengthOf, matchSegment, packLine, RUN_SPORTS, SEGMENT, touchesHidden, unpackLine, weekStart, type RunPoint, type RunSportId, type SavedSegment, type Spot } from '@vitamate/domain/run';
import { LoadError, Skeleton } from '../social/page';
import { Sheet } from '../social/Sheets';
import { Avatar, Segments as Tabs, SheetFrame, useSubmit } from '../social/ui';
import { errorText } from '../services/errorText';
import { useToday } from '../state/today';
import { openTrack, save, type RunRecords } from './data';
import { clock, dayText, useFormat } from './format';
import { RunMapView } from './Map';
import { clubApi, segmentApi, type Board, type ClubRow, type Scope, type SegmentRow } from './remote';
import { Ask, Chips, Empty, Shape, Shell, Stats, Toggle, useAct, useRunApp, useSay } from './ui';
import { ReportSheet } from './Report';

const keep = (segment: SegmentRow | SavedSegment, more: Partial<SavedSegment> = {}): SavedSegment => ({ id: segment.id, name: segment.name, sport: segment.sport, line: segment.line, meters: segment.meters, up: segment.up ?? null, mine: segment.mine, ...(segment.best ? { best: segment.best } : {}), ...more });
export function SegmentsPage() { return <Shell title="Segmentos">{(records) => <List records={records} />}</Shell>; }
function List({ records }: { records: RunRecords }) {
  const f = useFormat(), { userId } = useRunApp(), [near, setNear] = useState<SegmentRow[] | null>(null), [failed, setFailed] = useState(''), last = records.activities.find(({ shape }) => shape.length);
  // Se busca alrededor de la última salida: no hace falta pedir la ubicación para mirar.
  const load = useCallback(() => { const at = last && unpackLine(last.shape[0]!)[0]; if (!userId || !at) { setNear([]); return; } setFailed(''); segmentApi.near(at.lat, at.lon, 15).then(setNear, (reason) => setFailed(errorText(reason))); }, [userId, last?.id]);
  useEffect(load, [load]);
  const row = (segment: SavedSegment | SegmentRow) => <Link key={segment.id} to={`/vitarun/segmentos/${segment.id}`} className="vr-run"><Shape lines={[segment.line]} /><span><strong translate="no">{segment.name}</strong><small>{RUN_SPORTS[segment.sport].name}</small><b>{f.stretch(segment.meters)}{segment.best ? <i>{clock(segment.best)}</i> : null}</b></span><IonIcon icon={'favorite' in segment && segment.favorite ? star : chevronForward} /></Link>, known = new Set(records.segments.map(({ id }) => id)), others = near?.filter(({ id }) => !known.has(id)) ?? [];
  return <><p className="vr-lead">Un segmento es un tramo que se repite: una cuesta, una vuelta al parque. Compara tu tiempo contigo y, si quieres, con otras personas.</p>
    {records.segments.length > 0 && <section><h2>Míos y guardados</h2><div className="vr-list">{records.segments.map(row)}</div></section>}
    {userId && <section><h2>Cerca de donde corres</h2>{failed ? <LoadError text={failed} onRetry={load} /> : !near ? <Skeleton rows={2} /> : others.length ? <div className="vr-list">{others.map(row)}</div> : <p className="vr-quiet">Todavía no hay segmentos compartidos por aquí.</p>}</section>}
    {last ? <Link to={`/vitarun/segmentos/crear?actividad=${last.id}`} className="pill-button is-primary is-wide">Crear con mi última actividad</Link> : <p className="vr-quiet">Cuando termines una actividad al aire libre podrás crear segmentos con ella.</p>}</>;
}

export function SegmentPage() { const { id } = useParams<{ id: string }>(), [menu, setMenu] = useState(false); return <Shell key={id} title="Segmento" back="/vitarun/segmentos" actions={<button type="button" aria-label="Opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>}>{(records) => <One id={id} records={records} menu={menu} onMenu={setMenu} />}</Shell>; }
const SCOPES: Array<{ value: Scope; label: string }> = [{ value: 'me', label: 'Yo' }, { value: 'friends', label: 'Amigos' }, { value: 'club', label: 'Club' }, { value: 'all', label: 'Todos' }];
function One({ id, records, menu, onMenu }: { id: string; records: RunRecords; menu: boolean; onMenu(on: boolean): void }) {
  const f = useFormat(), today = useToday(), router = useIonRouter(), say = useSay(), { userId } = useRunApp(), [, act] = useAct(), saved = records.segments.find((item) => item.id === id);
  const [scope, setScope] = useState<Scope>('me'), [since, setSince] = useState<'all' | 'month' | 'week'>('all'), [club, setClub] = useState(''), [clubs, setClubs] = useState<ClubRow[]>([]), [board, setBoard] = useState<Board | null>(null), [failed, setFailed] = useState(''), [removing, setRemoving] = useState(false), [reporting, setReporting] = useState<{ type: 'run_segment' | 'run_effort'; id: string } | null>(null);
  const local = Boolean(saved && !userId);
  const load = useCallback(() => { if (local || (scope === 'club' && !club)) { setBoard(null); return; } setFailed(''); segmentApi.board(id, scope, since === 'all' ? undefined : since === 'week' ? weekStart(today) : `${today.slice(0, 7)}-01`, scope === 'club' ? club : undefined).then(setBoard, (reason) => { if ((reason as { status?: number }).status !== 404 || !saved) setFailed(errorText(reason)); }); }, [id, scope, since, club, today, local]);
  useEffect(load, [load]);
  useEffect(() => { if (scope === 'club' && !clubs.length) void clubApi.list().then(({ mine }) => { setClubs(mine); setClub(mine[0]?.id ?? ''); }, (reason) => setFailed(errorText(reason))); }, [scope, clubs.length]);
  const segment = board?.segment ?? saved;
  // Mis pasadas salen de mis propias actividades: no hace falta compartirlas para verlas.
  const mine = useMine(saved ?? (segment ? keep(segment) : undefined), records);
  if (!segment) return failed ? <LoadError text={failed} onRetry={load} /> : <Skeleton rows={3} tall />;
  const favorite = Boolean(saved?.favorite), best = mine?.length ? Math.min(...mine.map(({ seconds }) => seconds)) : null;
  return <><RunMapView tools tracks={[{ line: segment.line, color: '#c6e372', width: 6 }]} pins={endsOf(segment.line)} label="Mapa del segmento" /><header className="vr-title"><p>{RUN_SPORTS[segment.sport].name}{board?.segment.author && !board.segment.mine ? <> · {translate('de')} <span translate="no">{board.segment.author.name}</span></> : null}</p><h1 translate="no">{segment.name}</h1></header>
    <Stats big items={[['Distancia', f.stretch(segment.meters)], segment.up ? ['Desnivel', f.climb(segment.up)] : false, best !== null && ['Tu mejor', clock(best)], best !== null && RUN_SPORTS[segment.sport].pace && ['Ritmo', f.pace(best / segment.meters * 1_000), f.paceUnit]]} />
    <button type="button" className="pill-button is-wide" onClick={() => void save({ kind: 'segment', key: id, value: saved && favorite && !saved.mine ? null : keep(saved ?? segment, { favorite: favorite ? undefined : true, ...(best ? { best } : {}) }) })}><IonIcon icon={favorite ? star : starOutline} />{favorite ? 'Quitar de favoritos' : 'Seguir en vivo cuando pase por aquí'}</button>
    {userId && <Tabs label="Clasificación" value={scope} options={SCOPES} onChange={(next) => { setScope(next); setBoard(null); }} />}
    {scope === 'me' || !userId ? mine === null ? <Skeleton rows={2} /> : mine.length ? <div className="vr-list">{[...mine].sort((a, b) => a.seconds - b.seconds).slice(0, 20).map((pass, index) => <Link key={`${pass.activity}-${pass.at}`} to={`/vitarun/actividad/${pass.activity}`} className="vr-row"><i className="vr-place">{index + 1}</i><span><strong>{clock(pass.seconds)}</strong><small>{dayText(pass.day, { day: 'numeric', month: 'short', year: 'numeric' })}</small></span>{best !== null && pass.seconds > best && <em>+{clock(pass.seconds - best)}</em>}</Link>)}</div> : <p className="vr-quiet">Todavía no has pasado por aquí con una actividad guardada en este teléfono.</p> : <>
      {scope === 'club' && (clubs.length ? <Chips label="Club" value={club} options={clubs.map((item): [string, string] => [item.id, item.name])} onChange={(next) => setClub(next)} /> : <p className="vr-quiet">No estás en ningún club.</p>)}
      <Chips label="Periodo" value={since} options={[['all', 'Siempre'], ['month', 'Este mes'], ['week', 'Esta semana']]} onChange={(next) => setSince(next)} />
      {failed ? <LoadError text={failed} onRetry={load} /> : !board ? <Skeleton rows={3} /> : board.few ? <p className="vr-quiet">Hay muy pocas personas para mostrar una clasificación general.</p> : board.rows.length ? <div className="vr-list">{board.rows.map((row) => <div key={row.id} className={`vr-row${row.mine ? ' is-me' : ''}`}><i className="vr-place">{row.place}</i><Avatar person={row.person} size={36} /><span><strong translate="no">{row.person.name}</strong><small>{dayText(row.day)}</small></span><em>{clock(row.seconds)}</em>{!row.mine && <button type="button" className="icon-button" aria-label={t`Reportar el tiempo de ${row.person.name}`} onClick={() => setReporting({ type: 'run_effort', id: row.id })}><IonIcon icon={ellipsisHorizontal} /></button>}</div>)}</div> : <p className="vr-quiet">Nadie ha compartido un tiempo todavía. Para aparecer, activa «Contar esta actividad» en la tuya.</p>}
      <p className="vr-quiet">Sólo aparecen quienes lo eligieron. Los tiempos los calcula VITAMATE con el recorrido grabado y se descartan los que no corresponden al deporte.</p></>}
    <IonActionSheet isOpen={menu} onDidDismiss={() => onMenu(false)} buttons={[...(segment.mine ? [{ text: translate('Eliminar segmento'), role: 'destructive', handler: () => setRemoving(true) }] : saved ? [{ text: translate('Quitar de mi lista'), handler: () => void save({ kind: 'segment', key: id, value: null }) }] : []), ...(!segment.mine && userId ? [{ text: translate('Reportar'), handler: () => setReporting({ type: 'run_segment', id }) }] : []), { text: translate('Cancelar'), role: 'cancel' }]} />
    <Ask open={removing} title="¿Eliminar este segmento?" text="Si lo compartiste, también se borran los tiempos de todas las personas." yes="Eliminar" danger onYes={() => void act('drop', async () => { if (userId && board) await segmentApi.drop(id); await save({ kind: 'segment', key: id, value: null }); router.push('/vitarun/segmentos', 'back', 'replace'); })} onClose={() => setRemoving(false)} />
    <ReportSheet target={reporting} onClose={() => setReporting(null)} onDone={() => say(translate('Gracias. Lo va a revisar una persona.'))} /></>;
}
const endsOf = (line: string) => { const spots = unpackLine(line); return spots.length > 1 ? [{ ...spots.at(-1)!, kind: 'end' as const, text: 'Final' }, { ...spots[0]!, kind: 'start' as const, text: 'Inicio' }] : []; };
interface Pass { activity: string; seconds: number; at: number; day: string }
/** Busca las pasadas en las actividades recientes de este teléfono, de a una para no trabar la pantalla. */
function useMine(segment: SavedSegment | undefined, records: RunRecords): Pass[] | null {
  const [passes, setPasses] = useState<Pass[] | null>(null), id = segment?.id;
  useEffect(() => {
    if (!segment) return undefined;
    let gone = false; const line = unpackLine(segment.line), family = RUN_SPORTS[segment.sport].family, near = (shape: string[]) => shape.some((part) => unpackLine(part).some((spot) => Math.abs(spot.lat - line[0]!.lat) < .05 && Math.abs(spot.lon - line[0]!.lon) < .05));
    void (async () => {
      const found: Pass[] = [];
      for (const run of records.activities.filter((item) => item.hasTrack && RUN_SPORTS[item.sport].family === family && item.summary.meters >= segment.meters * .9 && near(item.shape)).slice(0, 60)) {
        if (gone) return;
        const opened = await openTrack(run).catch(() => null);
        if (opened) for (const match of matchSegment(opened.analysis.points, { id: segment.id, line })) found.push({ activity: run.id, seconds: match.seconds, at: match.at, day: run.at.slice(0, 10) });
        await new Promise((done) => { window.setTimeout(done, 0); });
      }
      if (!gone) setPasses(found);
    })();
    return () => { gone = true; };
  }, [id, records.activities.length]);
  return passes;
}

// ---------- Crear ----------

export function SegmentEditorPage() { const { search } = useLocation(), from = new URLSearchParams(search); return <Shell title="Nuevo segmento" back="/vitarun/segmentos">{(records) => <Create records={records} activity={from.get('actividad')} route={from.get('ruta')} />}</Shell>; }
function Create({ records, activity, route }: { records: RunRecords; activity: string | null; route: string | null }) {
  const f = useFormat(), run = records.activities.find(({ id }) => id === activity), path = records.routes.find(({ id }) => id === route), [points, setPoints] = useState<Array<Spot & { d: number; alt?: number }> | null>(null), [failed, setFailed] = useState(''), [range, setRange] = useState<[number, number]>([.3, .6]), [saving, setSaving] = useState(false);
  useEffect(() => {
    if (path) { let d = 0; const line = unpackLine(path.line); setPoints(line.map((spot, index) => { if (index) d += lengthOf([line[index - 1]!, spot]); return { ...spot, d }; })); return; }
    if (run) openTrack(run).then((opened) => setPoints((opened?.analysis.points ?? []).filter((point): point is RunPoint & Spot => point.lat !== undefined)), (reason) => setFailed(errorText(reason)));
  }, [run?.id, path?.id]);
  if (!run && !path) return <Empty title="Elige una actividad" text="Un segmento se recorta de un recorrido tuyo."><Link to="/vitarun/historial" className="pill-button">Ver mi historial</Link></Empty>;
  if (failed) return <LoadError text={failed} onRetry={() => window.location.reload()} />;
  if (!points) return <Skeleton rows={2} tall />;
  return <Cut points={points} range={range} onRange={setRange} sport={(run ?? path)!.sport} f={f} records={records} saving={saving} onSaving={setSaving} />;
}
function Cut({ points, range, onRange, sport, f, records, saving, onSaving }: { points: Array<Spot & { d: number; alt?: number }>; range: [number, number]; onRange(range: [number, number]): void; sport: RunSportId; f: ReturnType<typeof useFormat>; records: RunRecords; saving: boolean; onSaving(on: boolean): void }) {
  const all = useMemo(() => packLine(drawable(points, 1_200)), [points]), total = points.at(-1)?.d ?? 0, part = useMemo(() => points.filter(({ d }) => d >= range[0] * total && d <= range[1] * total), [points, range, total]), meters = (range[1] - range[0]) * total, line = useMemo(() => packLine(drawable(part, 400)), [part]);
  const up = useMemo(() => { let sum = 0, mark: number | undefined; for (const { alt } of part) { if (alt === undefined) continue; if (mark === undefined) { mark = alt; continue; } if (Math.abs(alt - mark) >= 2) { sum += Math.max(0, alt - mark); mark = alt; } } return mark === undefined ? null : Math.round(sum); }, [part]);
  const fits = meters >= SEGMENT.min && meters <= SEGMENT.max && part.length > 2, hidden = useMemo(() => touchesHidden(unpackLine(line), records.zones), [line, records.zones]);
  return <><RunMapView tracks={[{ line: all, color: '#8a918d', width: 4, alpha: .5 }, ...(part.length > 1 ? [{ line, color: '#c6e372', width: 7 }] : [])]} pins={part.length > 1 ? endsOf(line) : []} tools label="Recorta el segmento" />
    <label className="field vr-range"><span>{t`Empieza en ${f.far(range[0] * total)}`}</span><input type="range" min={0} max={1_000} value={Math.round(range[0] * 1_000)} onChange={(event) => { const value = Number(event.target.value) / 1_000; onRange([Math.min(value, range[1] - .005), range[1]]); }} /></label><label className="field vr-range"><span>{t`Termina en ${f.far(range[1] * total)}`}</span><input type="range" min={0} max={1_000} value={Math.round(range[1] * 1_000)} onChange={(event) => { const value = Number(event.target.value) / 1_000; onRange([range[0], Math.max(value, range[0] + .005)]); }} /></label>
    <Stats big items={[['Distancia', f.far(meters)], up !== null && ['Desnivel', f.climb(up)]]} />{!fits && <p className="vr-quiet">Un segmento mide de 200 m a 50 km.</p>}
    <button type="button" className="pill-button is-primary is-wide" disabled={!fits} onClick={() => onSaving(true)}>Continuar</button><Sheet open={saving} onClose={() => onSaving(false)}><NameSegment sport={sport} line={line} meters={meters} up={up} hidden={hidden} onClose={() => onSaving(false)} /></Sheet></>;
}
function NameSegment({ sport, line, meters, up, hidden, onClose }: { sport: RunSportId; line: string; meters: number; up: number | null; hidden: boolean; onClose(): void }) {
  const router = useIonRouter(), { userId } = useRunApp(), [name, setName] = useState(''), [audience, setAudience] = useState<'me' | 'friends' | 'everyone'>('me'), [sure, setSure] = useState(false), { busy, error, setError, submit } = useSubmit();
  const done = () => { if (!name.trim()) { setError(translate('Ponle un nombre.')); return; } if (audience !== 'me' && !sure) { setError(translate('Confirma que es un lugar por donde se puede pasar.')); return; } void submit(async () => { const id = crypto.randomUUID(); if (audience !== 'me') await segmentApi.create({ id, name: name.trim(), sport, line, up, audience }); await save({ kind: 'segment', key: id, value: { id, name: name.trim(), sport, line, meters, up, mine: true, favorite: true } }); onClose(); router.push(`/vitarun/segmentos/${id}`, 'forward', 'replace'); }); };
  return <SheetFrame title="Guardar segmento" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); done(); }}><label className="field"><span>Nombre</span><input value={name} maxLength={60} autoFocus onChange={(event) => { setName(event.target.value); setError(''); }} /></label>
    {userId && <fieldset><legend>¿Quién lo ve?</legend><Chips label="¿Quién lo ve?" value={audience} options={[['me', 'Sólo yo'], ...(hidden ? [] : [['friends', 'Amigos'], ['everyone', 'Todos']] as const)]} onChange={(next) => setAudience(next)} />{hidden && <small>Pasa por una de tus zonas ocultas, así que sólo puede ser para ti.</small>}</fieldset>}
    {audience !== 'me' && <div className="settings-group"><Toggle label="Es un lugar público y seguro" hint="No pasa por propiedad privada ni invita a correr entre coches." on={sure} onChange={setSure} /></div>}{error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="pill-button is-primary is-wide" disabled={busy}>Guardar</button></form></SheetFrame>;
}
