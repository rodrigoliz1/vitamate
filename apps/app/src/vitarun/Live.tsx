import { useEffect, useMemo, useRef, useState } from 'react';
import { IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { arrowUp, chevronDown, flagOutline, lockClosed, lockOpenOutline, mapOutline, pause, play, radio, resize, stop, volumeHigh, volumeMute } from 'ionicons/icons';
import { t, translate } from '@vitamate/domain';
import { bearing, BLOCKS, RUN_SPORTS, unpackLine, type LiveView } from '@vitamate/domain/run';
import { Sheet } from '../social/Sheets';
import { SheetFrame } from '../social/ui';
import { errorText } from '../services/errorText';
import { setDarkScreen } from '../services/nativePlatform';
import { workoutHaptics } from '../services/workoutActivity';
import { useBack } from '../services/useBack';
import { runState, setRun, useRun } from './data';
import { clock, readNumber, sportName, useFormat, type RunFormat } from './format';
import { discardLive, saveLive } from './finish';
import { LivePeople } from './LiveShare';
import { RunMapView, type MapHandle } from './Map';
import { liveApi } from './remote';
import { liveTrace, openLive, press, setVoice, spotLine, useLive, type Running } from './session';
import { beginLive, endLive, followLive } from './sharing';
import { Progress, RunScreen, useRunApp, useSay, useView } from './ui';

const HOLD = 900;
export function LiveRunPage() { const seen = useView(); return <RunScreen seen={seen} className="vr-live-page" scroll={false}><Recorder seen={seen} /></RunScreen>; }

function Recorder({ seen }: { seen: boolean }) {
  const router = useIonRouter(), goBack = useBack(), { userId } = useRunApp(), { ready, run } = useLive();
  useRun(userId);
  useEffect(() => { void openLive(userId); }, [userId]);
  useEffect(() => { if (!seen) return undefined; setDarkScreen(true); return () => setDarkScreen(false); }, [seen]);
  // Sin actividad no hay nada que ver aquí: pasa al volver atrás después de guardar.
  const left = useRef(false);
  useEffect(() => { if (seen && ready && !run && !left.current) { const timer = window.setTimeout(() => router.push('/vitarun', 'back', 'replace'), 400); return () => window.clearTimeout(timer); } return undefined; }, [seen, ready, run, router]);
  if (!run) return <main className="vr-live is-empty"><IonSpinner /></main>;
  return <Panel key={run.id} run={run} onSaved={(id) => { left.current = true; router.push(`/vitarun/actividad/${id}?nueva=1`, 'forward', 'replace'); }} onGone={() => { left.current = true; router.push('/vitarun', 'back', 'replace'); }} onHide={() => goBack('/vitarun')} />;
}

function Panel({ run, onSaved, onGone, onHide }: { run: Running; onSaved(id: string): void; onGone(): void; onHide(): void }) {
  const f = useFormat(), say = useSay(), { userId, weightKg, social } = useRunApp(), { cue, gps } = useLive();
  const { view, config } = run, map = useRef<MapHandle>(null), gpsSport = RUN_SPORTS[config.sport].gps;
  const [big, setBig] = useState(() => Boolean(runState().records.settings.bigNumbers)), [locked, setLocked] = useState(false), [asking, setAsking] = useState(false), [sharing, setSharing] = useState(false);
  const [saving, setSaving] = useState(false), [problem, setProblem] = useState(''), [typed, setTyped] = useState(''), [shared, setShared] = useState(run.meta.live ?? null);
  useEffect(() => { followLive(); }, [run.id]);

  // El trazo: primero lo que ya se recorrió; después, cada punto nuevo.
  const last = useRef<{ lat: number; lon: number } | null>(null), broken = useRef(false), drawn = useRef(false), showMap = gpsSport && !big && !run.interrupted && view.phase !== 'done';
  useEffect(() => { if (!showMap) return undefined; let gone = false; last.current = null; void liveTrace().then((lines) => { if (gone) return; lines.forEach((line) => { if (line) map.current?.extend(line, true); }); last.current = lines.length ? unpackLine(lines.at(-1)!).at(-1) ?? null : null; broken.current = !last.current; drawn.current = true; }); return () => { gone = true; drawn.current = false; }; }, [showMap]);
  useEffect(() => {
    if (view.phase !== 'running') { broken.current = true; return; }
    if (!showMap || !drawn.current || !view.at) return;
    const before = last.current; if (before && before.lat === view.at.lat && before.lon === view.at.lon) return;
    // Al reanudar, lo que se movió en pausa no se dibuja: el trazo nuevo empieza con la primera posición nueva.
    last.current = view.at; map.current?.extend(spotLine([view.at]), broken.current); broken.current = false;
  }, [showMap, view.at, view.phase]);
  const route = useMemo(() => config.route ? [{ line: config.route, color: '#9ec3ff', width: 5, dashed: true }] : [], [config.route]);

  const tap = (action: 'pause' | 'resume' | 'lap') => { workoutHaptics.set(); void press(action).catch((reason) => say(errorText(reason))); };
  const finish = async () => { setAsking(false); workoutHaptics.done(); await press('end').catch((reason) => say(errorText(reason))); };
  const keep = async () => {
    const meters = config.outdoor || !typed.trim() ? undefined : (readNumber(typed) ?? -1) * f.size;
    if (meters !== undefined && (meters < 50 || meters > 300_000)) { setProblem(translate('Revisa la distancia.')); return; }
    setSaving(true); setProblem('');
    try { onSaved((await saveLive(userId, weightKg, meters)).id); } catch (reason) { setProblem(errorText(reason)); setSaving(false); }
  };
  // Con algo que valga la pena y sin nada que preguntar, se guarda al momento.
  const short = view.active < 60 && view.meters < 100, auto = view.phase === 'done' && !short && config.outdoor, started = useRef(false);
  useEffect(() => { if (auto && !started.current) { started.current = true; void keep(); } }, [auto]);

  if (run.interrupted && view.phase !== 'done') return <main className="vr-live is-ask"><h1>Tu actividad sigue aquí</h1><p>VITAMATE se cerró mientras registrabas. Guardamos hasta el último dato: {f.far(view.meters)} en {clock(view.active)}. El tiempo que estuvo cerrada cuenta como pausa.</p>
    <button type="button" className="pill-button is-primary is-wide" onClick={() => tap('resume')}>Seguir registrando</button><button type="button" className="pill-button is-wide" onClick={() => void finish()}>Terminar y guardar</button></main>;
  if (view.phase === 'done') return <main className="vr-live is-ask">{auto && !problem ? <><IonSpinner /><p>Guardando tu actividad…</p></> : <>
    <h1>{short ? 'Fue muy corta' : problem ? 'No se pudo guardar' : translate('¿Qué distancia marcó la máquina?')}</h1>
    {short ? <p>{t`Registraste ${clock(view.active)} y ${f.far(view.meters)}. ¿La guardamos?`}</p> : problem ? <p>{problem}</p> : <p>{config.foot && view.meters ? t`Por tus pasos calculamos ${f.far(view.meters)}. Si la máquina marcó otra, escríbela.` : 'Es opcional: si la escribes, se guarda como dato tuyo y no cuenta para récords.'}</p>}
    {!config.outdoor && !short && <><label className="field"><span>{t`Distancia en ${f.unit}`}</span><input inputMode="decimal" value={typed} onChange={(event) => setTyped(event.target.value)} /></label></>}
    <button type="button" className="pill-button is-primary is-wide" disabled={saving} onClick={() => void keep()}>{saving ? <IonSpinner /> : problem && !short ? 'Reintentar' : 'Guardar'}</button>
    {(short || problem) && <button type="button" className="pill-button is-wide is-danger" disabled={saving} onClick={() => void discardLive().then(onGone)}>Descartar</button>}</>}</main>;

  const paused = view.phase !== 'running';
  return <main className={`vr-live${big ? ' is-big' : ''}${paused ? ' is-paused' : ''}${!gpsSport ? ' is-indoor' : ''}`}>
    {!big && gpsSport && <RunMapView ref={map} className="vr-live-map" camera="follow" user tools tracks={route} light={false} style="muted" room={[90, 16, 46, 16]} label="Mapa de tu actividad" />}
    <header className="vr-live-top"><button type="button" aria-label="Ocultar; la actividad sigue" disabled={locked} onClick={onHide}><IonIcon icon={chevronDown} /></button>
      <p className={`is-${view.gps}`} role="status"><i />{view.phase === 'auto' ? 'En pausa automática' : view.phase === 'paused' ? 'En pausa' : view.gps === 'lost' ? 'Sin señal GPS' : view.gps === 'poor' ? 'GPS débil' : sportName(config.sport)}{view.gps !== 'none' && gps && view.gps !== 'lost' ? ` ± ${Math.round(gps.acc)} m` : ''}</p>
      <div>{shared && <button type="button" className="is-sharing" aria-label="Compartiendo tu ubicación" disabled={locked} onClick={() => setSharing(true)}><IonIcon icon={radio} /></button>}<button type="button" aria-label={run.voice ? 'Apagar la voz' : 'Encender la voz'} disabled={locked} onClick={() => void setVoice(!run.voice)}><IonIcon icon={run.voice ? volumeHigh : volumeMute} /></button>{gpsSport && <button type="button" aria-label={big ? 'Ver el mapa' : 'Ver números grandes'} disabled={locked} onClick={() => { setBig(!big); setRun({ bigNumbers: !big }); }}><IonIcon icon={big ? mapOutline : resize} /></button>}</div></header>
    {shared && <button type="button" className="vr-sharing-bar" disabled={locked} onClick={() => setSharing(true)}><i />Compartiendo tu ubicación en VITA LIVE</button>}
    <section className="vr-live-board">
      <Guide view={view} f={f} />
      <div className="vr-live-main"><div><small>Distancia</small><strong>{f.distance(view.meters)}</strong><em>{f.unit}</em></div></div>
      <dl className="vr-live-grid">
        <Cell name="Tiempo" value={clock(view.active)} />
        {RUN_SPORTS[config.sport].pace ? <Cell name="Ritmo" value={f.pace(view.pace)} unit={f.paceUnit} /> : <Cell name="Velocidad" value={f.speed(view.speed)} unit={f.speedUnit} />}
        {RUN_SPORTS[config.sport].pace ? <Cell name="Promedio" value={f.pace(view.average)} unit={f.paceUnit} /> : <Cell name="Promedio" value={f.speed(view.average ? 1_000 / view.average : null)} unit={f.speedUnit} />}
        <Cell name={t`Vuelta ${view.lap.number}`} value={clock(view.lap.active)} unit={f.far(view.lap.meters)} />
        {view.hr !== null && <Cell name="Pulso" value={String(Math.round(view.hr))} unit="ppm" />}
        {view.cad !== null && <Cell name="Cadencia" value={String(Math.round(view.cad))} unit={config.foot ? 'pasos/min' : 'rpm'} />}
        {view.pow !== null && <Cell name="Potencia" value={String(Math.round(view.pow))} unit="W" />}
        {gpsSport && view.up !== null && <Cell name="Desnivel" value={f.climb(view.up)} />}
        <Cell name="Total con pausas" value={clock(view.elapsed)} />
      </dl>
      <p className="vr-cue" role="status" aria-live="polite">{cue}</p>
      <div className="vr-controls">
        {locked ? <Hold label="Mantén para desbloquear" icon={lockOpenOutline} onDone={() => setLocked(false)} /> : paused ? <>
          <button type="button" className="is-stop" onClick={() => setAsking(true)}><i><IonIcon icon={stop} /></i>Terminar</button>
          <button type="button" className="is-main" onClick={() => tap('resume')}><i><IonIcon icon={play} /></i>Seguir</button>
          <button type="button" onClick={() => setLocked(true)}><i><IonIcon icon={lockClosed} /></i>Bloquear</button></> : <>
          <button type="button" onClick={() => tap('lap')}><i><IonIcon icon={flagOutline} /></i>{view.block?.by === 'open' ? 'Siguiente' : 'Vuelta'}</button>
          <button type="button" className="is-main" onClick={() => tap('pause')}><i><IonIcon icon={pause} /></i>Pausa</button>
          <button type="button" onClick={() => setLocked(true)}><i><IonIcon icon={lockClosed} /></i>Bloquear</button></>}
      </div>
    </section>
    <Sheet open={asking} onClose={() => setAsking(false)}><SheetFrame title="¿Terminar tu actividad?" onClose={() => setAsking(false)}><p>{f.far(view.meters)} · {clock(view.active)}</p><button type="button" className="pill-button is-primary is-wide" onClick={() => void finish()}>Terminar y guardar</button><button type="button" className="pill-button is-wide" onClick={() => { setAsking(false); tap('resume'); }}>Seguir</button>{!shared && gpsSport && Boolean(social.overview?.friends.length) && <button type="button" className="text-button" onClick={() => { setAsking(false); setSharing(true); }}>Compartir mi ubicación en VITA LIVE</button>}</SheetFrame></Sheet>
    <Sheet open={sharing} onClose={() => setSharing(false)}><ShareNow run={run} shared={shared} onShared={setShared} onClose={() => setSharing(false)} /></Sheet>
  </main>;
}
const Cell = ({ name, value, unit }: { name: string; value: string; unit?: string }) => <div><dt>{name}</dt><dd>{value}{unit && <small>{unit}</small>}</dd></div>;

function ShareNow({ run, shared, onShared, onClose }: { run: Running; shared: { id: string; key: string } | null; onShared(live: { id: string; key: string } | null): void; onClose(): void }) {
  const { social } = useRunApp(), say = useSay(), [people, setPeople] = useState<string[] | null>(shared ? null : []), [hours, setHours] = useState(3);
  useEffect(() => { if (shared) void liveApi.list().then(({ mine }) => setPeople(mine?.people.map(({ id }) => id) ?? []), () => setPeople([])); }, [shared]);
  if (!people) return <SheetFrame title="VITA LIVE" onClose={onClose}><IonSpinner /></SheetFrame>;
  const save = async (next: string[]) => {
    onClose();
    try {
      if (shared && !next.length) { await endLive(shared); run.meta.live = undefined; onShared(null); say(translate('Dejaste de compartir tu ubicación.')); } else if (shared) { await liveApi.people(shared.id, next); say(translate('Listo.')); } else if (next.length) { const live = await beginLive(run.config.sport, hours, next); run.meta.live = live; onShared(live); followLive(); say(translate('Ya pueden ver dónde vas.')); }
    } catch (reason) { say(errorText(reason)); }
  };
  return <LivePeople now={Boolean(shared)} friends={social.overview?.friends ?? []} chosen={people} hours={hours} onHours={shared ? undefined : setHours} onSave={(next) => void save(next)} onClose={onClose} />;
}

/** Lo que toca ahora: bloque del entrenamiento, ruta, segmento u objetivo. */
function Guide({ view, f }: { view: LiveView; f: RunFormat }) {
  const { block, route, segment, goal, at, dir } = view;
  return <>
    {block && <div className={`vr-guide is-${block.kind}`}><span><strong>{translate(BLOCKS[block.kind].name)}{block.rounds > 1 ? ` ${block.round}/${block.rounds}` : ''}</strong><b>{block.by === 'time' ? clock(Math.ceil(block.left)) : block.by === 'distance' ? f.short(block.left) : 'Marca vuelta al terminar'}</b></span><Progress ratio={block.ratio} label="Bloque" /><small>{t`Bloque ${block.index + 1} de ${block.total}`}{block.pace ? ` · ${f.pace(block.pace[0])}–${f.pace(block.pace[1])} ${f.paceUnit}` : ''}</small></div>}
    {route && <div className={`vr-guide is-route${route.off ? ' is-off' : ''}`}><span>{route.off && route.to && at ? <IonIcon icon={arrowUp} style={{ transform: `rotate(${bearing(at, route.to) - (dir ?? 0)}deg)` }} aria-hidden="true" /> : null}<strong>{route.off ? t`Fuera de la ruta: está a ${f.short(route.away)}` : 'En la ruta'}</strong><b>{t`Faltan ${f.short(route.left)}`}</b></span></div>}
    {segment && <div className="vr-guide"><span><strong translate="no">{segment.name}</strong><b>{segment.state === 'near' ? 'Empieza aquí' : clock(segment.seconds)}</b></span><small>{segment.state === 'on' ? t`Faltan ${f.short(segment.left)}` : segment.state === 'done' ? 'Terminado' : ''}{segment.best ? ` · ${t`Tu mejor: ${clock(segment.best)}`}` : ''}</small></div>}
    {goal && !block && <div className={`vr-guide${goal.done ? ' is-done' : ''}`}><span><strong>{goal.done && goal.kind !== 'pace' ? '¡Objetivo cumplido!' : 'Objetivo'}</strong><b>{goal.kind === 'distance' ? goal.done ? f.far(goal.value, 1) : t`Faltan ${f.short(goal.left)}` : goal.kind === 'time' ? goal.done ? clock(goal.value) : t`Faltan ${clock(goal.left)}` : `${f.pace(goal.value)} ${f.paceUnit}`}</b></span>{goal.kind !== 'pace' && <Progress ratio={goal.ratio} label="Objetivo" />}</div>}
  </>;
}
function Hold({ label, icon, onDone }: { label: string; icon: string; onDone(): void }) {
  const [on, setOn] = useState(false), timer = useRef(0);
  const stopIt = () => { window.clearTimeout(timer.current); setOn(false); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const begin = () => { setOn(true); workoutHaptics.tap(); timer.current = window.setTimeout(() => { workoutHaptics.done(); onDone(); }, HOLD); };
  return <button type="button" className={`vr-hold${on ? ' is-on' : ''}`} onPointerDown={begin} onPointerUp={stopIt} onPointerLeave={stopIt} onPointerCancel={stopIt} onContextMenu={(event) => event.preventDefault()} onKeyDown={(event) => { if (event.key === 'Enter' && !event.repeat) begin(); }} onKeyUp={stopIt}><i style={{ transitionDuration: on ? `${HOLD}ms` : '160ms' }} /><IonIcon icon={icon} />{label}</button>;
}
