import { useEffect, useMemo, useRef, useState } from 'react';
import { IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { bluetooth, chevronForward, navigate, radio, timerOutline, volumeHigh, walk, watchOutline } from 'ionicons/icons';
import { useLocation } from 'react-router-dom';
import { t, translate } from '@vitamate/domain';
import { boxOf, lengthOf, metersBetween, RUN_SPORT_IDS, RUN_SPORTS, RUN_TEMPLATES, unpackLine, type LiveGoal, type RunSportId, type RunWorkout } from '@vitamate/domain/run';
import { NavBar } from '../social/page';
import { Sheet } from '../social/Sheets';
import { SheetFrame } from '../social/ui';
import { workoutHaptics } from '../services/workoutActivity';
import { setRun, type RunRecords } from './data';
import { clock, readClock, readNumber, useFormat, usualTitle } from './format';
import { onPhone, VitaRun, type SensorState, type WatchState } from './native';
import { RunMapView } from './Map';
import { askPermission, cool, makeConfig, openLive, prepare, startRun, useLive, type RunMeta } from './session';
import { LivePeople } from './LiveShare';
import { beginLive } from './sharing';
import { Chips, RunScreen, Shape, SportIcon, Toggle, useRunApp, useSay, useView, WithRuns } from './ui';

export function StartPage() {
  const seen = useView();
  return <RunScreen seen={seen}><main className="page-shell sub-page vr vr-prep"><NavBar title="Preparar" back="/vitarun" /><WithRuns>{(records) => <Prepare records={records} seen={seen} />}</WithRuns></main></RunScreen>;
}
type Panel = 'goal' | 'route' | 'workout' | 'voice' | 'live' | 'gear' | null;
const PROBLEMS = { location: 'VITAMATE no tiene permiso para usar tu ubicación. Actívalo en Ajustes del iPhone para registrar tu recorrido.', watch: 'Tu Apple Watch ya está registrando una actividad. Termínala ahí primero para no contarla dos veces.', busy: 'Ya hay una actividad en curso.', disk: 'No hay espacio para guardar la actividad. Libera un poco e inténtalo otra vez.', engine: 'No pudimos empezar. Cierra VITAMATE y vuelve a abrirlo.' };

function Prepare({ records, seen }: { records: RunRecords; seen: boolean }) {
  const router = useIonRouter(), { search } = useLocation(), say = useSay(), f = useFormat(), { userId, social } = useRunApp();
  const { settings, routes, workouts, gear, segments, plans } = records;
  const { gps, permission, run } = useLive();
  const asked = useMemo(() => new URLSearchParams(search), [search]);
  const [sport, setSport] = useState<RunSportId>(() => asked.get('ruta') ? routes.find(({ id }) => id === asked.get('ruta'))?.sport ?? settings.sport : settings.sport);
  const [name, setName] = useState(''), [panel, setPanel] = useState<Panel>(null), [goal, setGoal] = useState<LiveGoal | null>(null);
  const [route, setRoute] = useState<string | null>(asked.get('ruta'));
  const session = useMemo(() => { const [plan, id] = (asked.get('sesion') ?? '').split(':'); const found = plans.find((item) => item.id === plan); return found ? { plan: found.id, session: found.sessions.find((item) => item.id === id) } : null; }, [asked, plans]);
  const [workout, setWorkout] = useState<RunWorkout | null>(() => session?.session?.workout ? { id: session.session.id, name: translate(session.session.name), groups: session.session.workout } : [...workouts, ...RUN_TEMPLATES].find(({ id }) => id === asked.get('entrenamiento')) ?? null);
  const [people, setPeople] = useState<string[]>([]), [hours, setHours] = useState(3), [starting, setStarting] = useState(0), [count, setCount] = useState(0);
  const [sensors, setSensors] = useState<SensorState | null>(null), [watch, setWatch] = useState<WatchState | null>(null);
  const info = RUN_SPORTS[sport], pair = gear.filter(({ retired, kind }) => !retired && (kind === 'bike') === (info.family === 'ride'));
  const [worn, setWorn] = useState<string | null>(() => pair.find(({ id }) => id === settings.lastGear)?.id ?? pair.find(({ main }) => main)?.id ?? null);
  const line = routes.find(({ id }) => id === route);
  const moved = useRef(false);

  useEffect(() => { void openLive(userId); }, [userId]);
  // El GPS sólo se enciende con esta pantalla a la vista y se apaga al salir, a menos que haya empezado.
  useEffect(() => { if (!seen || !info.gps) return undefined; void prepare(); return () => { if (!moved.current) void cool(); }; }, [seen, info.gps]);
  useEffect(() => {
    if (!seen || !onPhone) return undefined;
    void VitaRun.sensors({}).then(setSensors); void VitaRun.watch({}).then(setWatch);
    const hear = VitaRun.addListener('sensors', setSensors);
    return () => { void hear.then((handle) => handle.remove()); };
  }, [seen]);
  useEffect(() => { if (session?.session?.meters && !goal && !session.session.workout) setGoal({ kind: 'distance', value: session.session.meters }); }, [session]);
  useEffect(() => { if (run && seen && !moved.current) { moved.current = true; router.push('/vitarun/en-vivo', 'forward', 'replace'); } }, [run, seen, router]);

  const denied = info.gps && permission?.location === 'denied', signal = !info.gps ? 'none' : denied ? 'denied' : permission?.location === 'ask' ? 'ask' : !gps ? 'wait' : gps.acc <= 15 ? 'good' : gps.acc <= 35 ? 'fair' : 'poor';
  const near = useMemo(() => { if (!gps) return segments.filter(({ favorite, sport: own }) => favorite && RUN_SPORTS[own].family === info.family); return segments.filter((segment) => { if (RUN_SPORTS[segment.sport].family !== info.family) return false; const box = boxOf([unpackLine(segment.line)]); return box !== null && metersBetween(gps, { lat: (box.north + box.south) / 2, lon: (box.east + box.west) / 2 }) < 40_000; }); }, [segments, gps, info.family]);

  const begin = async () => {
    if (starting) return;
    if (signal === 'ask') { await askPermission('location'); return; }
    if (denied) { say(translate(PROBLEMS.location)); return; }
    workoutHaptics.set(); setStarting(1);
    // iOS lo pregunta una vez, antes de la cuenta regresiva: así la primera actividad ya mide cadencia.
    if (onPhone && info.foot && permission?.motion === 'ask') await Promise.race([askPermission('motion').catch(() => undefined), new Promise((done) => { window.setTimeout(done, 20_000); })]);
    // Contar hasta tres da tiempo de guardar el teléfono; tocar de nuevo lo salta.
    for (let left = 3; left > 0 && !skip.current; left -= 1) { setCount(left); workoutHaptics.tap(); await new Promise((done) => { window.setTimeout(done, 800); }); }
    setCount(0); skip.current = false;
    const meta: RunMeta = { title: name.trim() || usualTitle(sport, Date.now()), ...(worn ? { gear: worn } : {}), ...(line ? { route: line.id } : {}), ...(workout ? { workout: workout.name } : {}), ...(session ? { plan: session.plan, session: session.session?.id } : {}) };
    if (people.length) try { meta.live = await beginLive(sport, hours, people); } catch { say(translate('VITA LIVE no pudo empezar. Tu actividad sí se registra.')); }
    const config = makeConfig({ sport, autoPause: settings.autoPause, miles: f.miles, voice: settings.voice, cues: settings.cues, goal, workout: workout && { name: workout.name, groups: workout.groups }, route: line?.line ?? null, segments: info.gps ? near.slice(0, 30).map(({ id, name: title, line: shape, best }) => ({ id, name: title, line: shape, ...(best ? { best } : {}) })) : [], name: meta.title!, lockScreen: settings.lockScreen });
    const problem = await startRun(config, meta).catch(() => 'engine' as const);
    setStarting(0);
    if (problem) { say(translate(PROBLEMS[problem])); return; }
    workoutHaptics.done();
    setRun({ sport, ...(worn ? { lastGear: worn } : {}) });
  };
  const skip = useRef(false);
  const goalLabel = goal ? goal.kind === 'distance' ? f.far(goal.value, 1) : goal.kind === 'time' ? clock(goal.value) : `${f.pace(goal.value)} ${f.paceUnit}` : 'Sin objetivo';
  return <>
    <div className="vr-prep-map">{info.gps && seen ? <RunMapView className="is-prep" user={onPhone && permission?.location === 'granted'} camera={line ? 'fit' : 'follow'} tools tracks={line ? [{ line: line.line, color: '#9ec3ff', width: 5, dashed: true }] : []} label="Mapa de mi posición" /> : <div className="vr-indoor"><SportIcon sport={sport} /><p>{info.gps ? '' : translate('En interiores no se dibuja un recorrido: cuentan el tiempo, tus pasos y los sensores. Al terminar puedes escribir la distancia de la máquina.')}</p></div>}
      {info.gps && <p className={`vr-signal is-${signal}`} role="status"><i />{{ none: '', denied: 'Sin permiso de ubicación', ask: 'Falta tu permiso para usar el GPS', wait: 'Buscando señal GPS…', good: 'GPS listo', fair: 'Señal GPS regular', poor: 'Señal GPS débil' }[signal]}{gps && signal !== 'denied' ? <span> ± {f.miles ? `${Math.round(gps.acc * 3.28)} ft` : `${Math.round(gps.acc)} m`}</span> : null}</p>}</div>
    {denied && <section className="vr-warn"><p>VITAMATE no puede usar tu ubicación. En el iPhone: Ajustes › Apps › VITAMATE › Ubicación › «Al usar la app». También puedes elegir una actividad de interior.</p></section>}
    {!denied && info.gps && permission && !permission.precise && <section className="vr-warn"><p>Tu ubicación está como aproximada: el recorrido y la distancia saldrían mal.</p><button type="button" className="pill-button" onClick={() => void askPermission('location')}>Usar ubicación exacta por esta vez</button></section>}
    {!onPhone && info.gps && <section className="vr-warn"><p>En la web, el registro sólo sigue mientras esta página esté abierta y con la pantalla encendida. En el iPhone sigue con la pantalla bloqueada.</p></section>}
    <Chips label="Deporte" value={sport} options={RUN_SPORT_IDS.map((id): [RunSportId, string] => [id, RUN_SPORTS[id].name])} onChange={(next) => { setSport(next); setWorn(gear.find((item) => !item.retired && (item.kind === 'bike') === (RUN_SPORTS[next].family === 'ride') && item.main)?.id ?? null); if (!RUN_SPORTS[next].gps) { setRoute(null); setPeople([]); } }} />
    <label className="field"><span>Nombre (opcional)</span><input value={name} maxLength={80} placeholder={usualTitle(sport, Date.now())} onChange={(event) => setName(event.target.value)} /></label>
    <section className="settings-group">
      <Option icon={chevronForward} label="Objetivo" value={goalLabel} onClick={() => setPanel('goal')} />
      <Option icon={timerOutline} label="Entrenamiento" value={workout ? translate(workout.name) : 'Libre'} onClick={() => setPanel('workout')} />
      {info.gps && <Option icon={navigate} label="Ruta" value={line?.name ?? 'Sin ruta'} onClick={() => setPanel('route')} />}
      <Option icon={walk} label={info.family === 'ride' ? 'Bicicleta' : 'Calzado'} value={pair.find(({ id }) => id === worn)?.model || pair.find(({ id }) => id === worn)?.brand || 'Sin elegir'} onClick={() => pair.length ? setPanel('gear') : router.push('/vitarun/equipo')} />
      {info.gps && <Option icon={radio} label="VITA LIVE" value={people.length ? people.length === 1 ? '1 persona' : t`${people.length} personas` : 'No compartir'} onClick={() => social.overview?.friends.length ? setPanel('live') : router.push('/vitarun/live')} />}
    </section>
    <section className="settings-group">
      {info.gps && <Toggle label="Pausa automática" hint="Se detiene sola cuando te paras y sigue cuando avanzas" on={settings.autoPause} onChange={(autoPause) => setRun({ autoPause })} />}
      <Toggle label="Avisos de voz" hint={settings.cues.every ? t`Cada ${f.far(settings.cues.every, settings.cues.every % f.size ? 1 : 0)}` : 'Se configuran en Ajustes de VITARUN'} on={settings.voice} onChange={(voice) => setRun({ voice })} />
      <Option icon={volumeHigh} label="Qué dice la voz" value="" onClick={() => router.push('/vitarun/ajustes')} />
      {onPhone && <Option icon={bluetooth} label="Sensores" value={sensors?.items.some(({ connected }) => connected) ? t`${sensors.items.filter(({ connected }) => connected).length} conectado` : sensors?.items.some(({ saved }) => saved) ? 'Buscando…' : 'Ninguno'} onClick={() => router.push('/vitarun/sensores')} />}
      {watch?.installed && <Option icon={watchOutline} label="Apple Watch" value={watch.recording ? 'Registrando' : watch.hr ? t`${Math.round(watch.hr)} ppm` : 'Medir mi pulso'} onClick={() => void VitaRun.watch({ action: 'sensor' }).then(setWatch)} />}
    </section>
    <div className="vr-go"><button type="button" className={signal === 'good' || !info.gps ? 'is-ready' : ''} disabled={denied} onClick={() => { if (count) skip.current = true; else void begin(); }}>{count ? <b>{count}</b> : starting ? <IonSpinner /> : signal === 'ask' ? 'Permitir GPS' : 'Iniciar'}</button>{signal === 'wait' || signal === 'poor' ? <small>Puedes empezar ya; los primeros metros pueden salir menos exactos.</small> : null}</div>

    <Sheet open={panel === 'goal'} onClose={() => setPanel(null)}><GoalSheet goal={goal} onSave={(next) => { setGoal(next); setPanel(null); }} onClose={() => setPanel(null)} /></Sheet>
    <Sheet open={panel === 'workout'} onClose={() => setPanel(null)}><SheetFrame title="Entrenamiento" onClose={() => setPanel(null)}><div className="vr-pick"><button type="button" aria-pressed={!workout} onClick={() => { setWorkout(null); setPanel(null); }}><strong>Libre</strong></button>{[...workouts, ...RUN_TEMPLATES].map((item) => <button type="button" key={item.id} aria-pressed={workout?.id === item.id} onClick={() => { setWorkout(item); setPanel(null); }}><strong>{translate(item.name)}</strong><small>{item.groups.reduce((sum, { times, blocks }) => sum + times * blocks.length, 0)} bloques</small></button>)}</div><button type="button" className="pill-button is-wide" onClick={() => { setPanel(null); router.push('/vitarun/entrenamientos'); }}>Crear o editar entrenamientos</button></SheetFrame></Sheet>
    <Sheet open={panel === 'route'} onClose={() => setPanel(null)}><SheetFrame title="Ruta" onClose={() => setPanel(null)}><div className="vr-pick"><button type="button" aria-pressed={!route} onClick={() => { setRoute(null); setPanel(null); }}><strong>Sin ruta</strong></button>{routes.map((item) => <button type="button" key={item.id} aria-pressed={route === item.id} onClick={() => { setRoute(item.id); setPanel(null); }}><Shape lines={[item.line]} width={48} height={48} stroke={2.5} /><span><strong>{item.name}</strong><small>{f.far(item.meters || lengthOf(unpackLine(item.line)), 1)}</small></span></button>)}</div><button type="button" className="pill-button is-wide" onClick={() => { setPanel(null); router.push('/vitarun/rutas/crear'); }}>Crear una ruta</button></SheetFrame></Sheet>
    <Sheet open={panel === 'gear'} onClose={() => setPanel(null)}><SheetFrame title={info.family === 'ride' ? 'Bicicleta' : 'Calzado'} onClose={() => setPanel(null)}><div className="vr-pick"><button type="button" aria-pressed={!worn} onClick={() => { setWorn(null); setPanel(null); }}><strong>Sin elegir</strong></button>{pair.map((item) => <button type="button" key={item.id} aria-pressed={worn === item.id} onClick={() => { setWorn(item.id); setPanel(null); }}><strong>{[item.brand, item.model].filter(Boolean).join(' ')}</strong></button>)}</div></SheetFrame></Sheet>
    <Sheet open={panel === 'live'} onClose={() => setPanel(null)}><LivePeople friends={social.overview?.friends ?? []} chosen={people} hours={hours} onHours={setHours} onSave={(next) => { setPeople(next); setPanel(null); }} onClose={() => setPanel(null)} /></Sheet>
  </>;
}
const Option = ({ icon, label, value, onClick }: { icon: string; label: string; value: string; onClick(): void }) => <button type="button" className="settings-row vr-option" onClick={onClick}><IonIcon icon={icon} /><strong>{label}</strong><span>{value}</span><IonIcon icon={chevronForward} /></button>;

export function GoalSheet({ goal, onSave, onClose }: { goal: LiveGoal | null; onSave(goal: LiveGoal | null): void; onClose(): void }) {
  const f = useFormat(), [kind, setKind] = useState<LiveGoal['kind']>(goal?.kind ?? 'distance');
  const [text, setText] = useState(goal ? goal.kind === 'distance' ? String(Math.round(goal.value / f.size * 100) / 100) : goal.kind === 'time' ? clock(goal.value) : f.pace(goal.value) : ''), [bad, setBad] = useState(false);
  const save = () => {
    const number = kind === 'distance' ? (readNumber(text) ?? 0) * f.size : kind === 'time' ? readClock(text) ?? 0 : (readClock(text.includes(':') ? text : `${text}:00`) ?? 0) / f.size * 1_000;
    const fits = kind === 'distance' ? number >= 100 && number <= 300_000 : kind === 'time' ? number >= 60 && number <= 86_400 : number >= 120 && number <= 1_800;
    if (!fits) { setBad(true); return; }
    onSave({ kind, value: number });
  };
  const quick = kind === 'distance' ? [3, 5, 10, 21.1] : kind === 'time' ? [20, 30, 45, 60] : [];
  return <SheetFrame title="Objetivo" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); save(); }}>
    <Chips label="Tipo de objetivo" value={kind} options={[['distance', 'Distancia'], ['time', 'Tiempo'], ['pace', 'Ritmo']]} onChange={(next) => { setKind(next); setText(''); setBad(false); }} />
    <label className="field"><span>{kind === 'distance' ? t`Distancia en ${f.unit}` : kind === 'time' ? 'Tiempo en minutos o h:mm:ss' : t`Ritmo por ${f.unit}, por ejemplo 5:30`}</span><input value={text} inputMode={kind === 'distance' ? 'decimal' : 'numeric'} placeholder={kind === 'distance' ? '5' : kind === 'time' ? '30' : '5:30'} autoFocus onChange={(event) => { setText(event.target.value.replace(/^(\d{1,2})(\d{2})$/, kind === 'pace' ? '$1:$2' : '$&')); setBad(false); }} /></label>
    {quick.length > 0 && <div className="vr-chips">{quick.map((value) => <button type="button" key={value} onClick={() => { setText(String(value)); setBad(false); }}>{value} {kind === 'distance' ? f.unit : 'min'}</button>)}</div>}
    {bad && <p className="form-error" role="alert">Revisa el dato: no parece posible.</p>}
    <button type="submit" className="pill-button is-primary is-wide">Usar este objetivo</button>{goal && <button type="button" className="pill-button is-wide" onClick={() => onSave(null)}>Quitar objetivo</button>}</form></SheetFrame>;
}
