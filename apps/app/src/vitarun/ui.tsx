import { createContext, useContext, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { IonAlert, IonContent, IonIcon, IonPage, IonSpinner, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { barbell, bicycle, chevronForward, footsteps, speedometer, trailSign, walk, walkOutline } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { translate } from '@vitamate/domain';
import { drawBox, RUN_SPORTS, unpackLine, type RunSportId } from '@vitamate/domain/run';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { errorText } from '../services/errorText';
import type { SocialState } from '../state/useSocial';
import { workoutHaptics } from '../services/workoutActivity';
import { runState, syncRun, useRun, type RunRecords } from './data';
import './run.css';

/** Lo que la app le presta a VITARUN. */
export interface RunApp { userId: string | null; weightKg: number; social: SocialState }
const AppContext = createContext<RunApp | null>(null);
export const RunAppProvider = AppContext.Provider;
export const useRunApp = (): RunApp => useContext(AppContext)!;
const SeenContext = createContext(true);
/** Falso cuando otra pantalla la tapa: los mapas y el GPS se sueltan. */
export const useSeen = (): boolean => useContext(SeenContext);

const SayContext = createContext<(text: string) => void>(() => undefined);
export const useSay = () => useContext(SayContext);
/** Ejecuta una acción del servidor una sola vez y cuenta si falló. */
export function useAct(): [string, (key: string, action: () => Promise<unknown>, done?: string) => Promise<boolean>] {
  const [busy, setBusy] = useState(''), running = useRef(false), say = useSay();
  return [busy, async (key, action, done) => {
    if (running.current) return false;
    running.current = true; setBusy(key);
    try { await action(); if (done) say(done); return true; } catch (reason) { say(errorText(reason, 'No se pudo. Inténtalo de nuevo.')); return false; } finally { running.current = false; setBusy(''); }
  }];
}

export function useView(): boolean {
  const [seen, setSeen] = useState(false);
  useIonViewWillEnter(() => setSeen(true)); useIonViewWillLeave(() => setSeen(false));
  return seen;
}
export function RunScreen({ seen, className = '', scroll = true, children }: { seen: boolean; className?: string; scroll?: boolean; children: ReactNode }) {
  const [say, toast] = useToast();
  return <IonPage className={`app-page vr-page ${className}`}><IonContent fullscreen scrollY={scroll}><SeenContext.Provider value={seen}><SayContext.Provider value={say}>{children}</SayContext.Provider></SeenContext.Provider></IonContent>{toast}</IonPage>;
}
export function WithRuns({ children }: { children(records: RunRecords): ReactNode }) {
  const { userId } = useRunApp(), { loaded, unreadable, records } = useRun(userId);
  if (unreadable) return <LoadError text="Lo que guardaste sigue en este dispositivo." onRetry={() => void syncRun()} />;
  return loaded ? <>{children(records)}</> : <Skeleton rows={3} tall />;
}
export function Shell({ title, back = '/vitarun', actions, className = '', children }: { title: string; back?: string; actions?: ReactNode; className?: string; children(records: RunRecords): ReactNode }) {
  const seen = useView();
  return <RunScreen seen={seen}><main className={`page-shell sub-page vr ${className}`}><NavBar title={title} back={back}>{actions}</NavBar><WithRuns>{children}</WithRuns></main></RunScreen>;
}

const ART: Record<RunSportId, string> = { run: footsteps, track: speedometer, trail: trailSign, walk, hike: walkOutline, ride: bicycle, treadmill: barbell, indoor_ride: bicycle };
export const SportIcon = ({ sport }: { sport: RunSportId }) => <IonIcon icon={ART[sport]} aria-hidden="true" />;

export const Empty = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => <section className="empty-state"><h2>{title}</h2><p>{text}</p>{children}</section>;
export const Head = ({ title, to, link = 'Ver todo' }: { title: string; to?: string; link?: string }) => <header className="vr-head"><h2>{title}</h2>{to && <Link to={to}>{link}<IonIcon icon={chevronForward} /></Link>}</header>;
export function Stats({ items, big }: { items: Array<[string, ReactNode, string?] | null | false>; big?: boolean }) {
  return <dl className={`vr-stats${big ? ' is-big' : ''}`}>{items.filter((item) => item !== null && item !== false).map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>)}</dl>;
}
export function Toggle({ label, hint, on, disabled, onChange }: { label: string; hint?: string; on: boolean; disabled?: boolean; onChange(on: boolean): void }) {
  return <div className="settings-row"><span className="vr-row-text"><strong>{label}</strong>{hint && <small>{hint}</small>}</span><button type="button" role="switch" className="switch" aria-label={label} aria-checked={on} disabled={disabled} onClick={() => { workoutHaptics.tap(); onChange(!on); }}><i /></button></div>;
}
export function Chips<T extends string | number>({ label, value, options, onChange }: { label: string; value: T | null; options: ReadonlyArray<readonly [T, string]>; onChange(value: T): void }) {
  return <div className="vr-chips" role="radiogroup" aria-label={label}>{options.map(([id, name]) => <button type="button" role="radio" key={id} aria-checked={id === value} onClick={() => { workoutHaptics.tap(); onChange(id); }}>{name}</button>)}</div>;
}
export const Progress = ({ ratio, label }: { ratio: number; label?: string }) => <span className="vr-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)} aria-label={label}><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, ratio))})` }} /></span>;
export const Wait = ({ busy, children }: { busy: boolean; children: ReactNode }) => busy ? <IonSpinner /> : <>{children}</>;
export function Ask({ open, title, text, yes, danger, onYes, onClose }: { open: boolean; title: string; text?: string; yes: string; danger?: boolean; onYes(): void; onClose(): void }) {
  return <IonAlert isOpen={open} onDidDismiss={onClose} header={translate(title)} message={text && translate(text)} buttons={[{ text: translate('Cancelar'), role: 'cancel' }, { text: translate(yes), role: danger ? 'destructive' : undefined, handler: onYes }]} />;
}

/** El dibujo del recorrido, sin mapa. */
export function Shape({ lines, width = 72, height = 72, stroke = 3, className = '' }: { lines: string[]; width?: number; height?: number; stroke?: number; className?: string }) {
  const paths = useMemo(() => drawBox(lines.map(unpackLine), width, height, stroke * 2).map((line) => line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')), [lines, width, height, stroke]);
  return <svg className={`vr-shape ${className}`} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">{paths.map((points, index) => <polyline key={index} points={points} strokeWidth={stroke} />)}</svg>;
}

// ---------- Gráficas ----------

export interface ChartPoint { x: number; y: number | null; index: number }
/** Línea con huecos donde no hubo datos. Al deslizar el dedo dice qué pasaba ahí. */
export function Chart({ label, points, flip, format, formatX, color = 'var(--vr)', at, onPick, average }: { label: string; points: ChartPoint[]; /** El ritmo más rápido va arriba. */ flip?: boolean; format(value: number): string; formatX(value: number): string; color?: string; at?: number | null; onPick(point: ChartPoint | null): void; average?: number | null }) {
  const W = 340, H = 132, box = useRef<SVGSVGElement>(null);
  const made = useMemo(() => {
    const values = points.flatMap(({ y }) => y === null ? [] : [y]).sort((a, b) => a - b);
    if (values.length < 2) return null;
    // Un instante raro no aplasta toda la gráfica.
    let low = values[Math.floor(values.length * .02)]!, high = values[Math.ceil(values.length * .98) - 1]!;
    const room = Math.max((high - low) * .12, Math.abs(high) * .02, .5); low -= room; high += room;
    const from = points[0]!.x, to = points.at(-1)!.x || 1;
    const px = (x: number) => (x - from) / Math.max(1e-6, to - from) * W, py = (y: number) => { const part = Math.max(0, Math.min(1, (y - low) / (high - low))); return 6 + (flip ? part : 1 - part) * (H - 12); };
    const parts: string[] = []; let run: string[] = [], area = '', startX = 0, lastX = 0;
    const close = () => { if (run.length > 1) { parts.push(`M${run.join('L')}`); area += `M${startX},${H}L${run.join('L')}L${lastX},${H}Z`; } run = []; };
    for (const { x, y } of points) { if (y === null) { close(); continue; } const left = px(x); if (!run.length) startX = left; lastX = left; run.push(`${left.toFixed(1)},${py(y).toFixed(1)}`); }
    close();
    return { parts, area, px, py, low, high, from, to };
  }, [points, flip]);
  if (!made) return null;
  const chosen = at === null || at === undefined ? null : points.reduce<ChartPoint | null>((best, point) => point.y !== null && (!best || Math.abs(point.index - at) < Math.abs(best.index - at)) ? point : best, null);
  const pick = (event: PointerEvent) => {
    const area = box.current!.getBoundingClientRect(), x = made.from + Math.max(0, Math.min(1, (event.clientX - area.left) / area.width)) * (made.to - made.from);
    onPick(points.reduce<ChartPoint | null>((best, point) => point.y !== null && (!best || Math.abs(point.x - x) < Math.abs(best.x - x)) ? point : best, null));
  };
  return <figure className="vr-chart"><figcaption><strong>{label}</strong><span>{chosen ? <><b>{format(chosen.y!)}</b> · {formatX(chosen.x)}</> : average ? <>Promedio <b>{format(average)}</b></> : null}</span></figcaption>
    <svg ref={box} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${translate(label)}: ${format(flip ? made.high : made.low)} – ${format(flip ? made.low : made.high)}`} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pick(event); }} onPointerMove={(event) => { if (event.buttons || event.pointerType === 'mouse') pick(event); }} onPointerLeave={(event) => { if (event.pointerType === 'mouse') onPick(null); }}>
      <path d={made.area} fill={color} opacity=".14" />{average && average > made.low && average < made.high ? <line x1="0" x2={W} y1={made.py(average)} y2={made.py(average)} className="vr-average" /> : null}
      {made.parts.map((path, index) => <path key={index} d={path} stroke={color} className="vr-line" />)}
      {chosen && <line x1={made.px(chosen.x)} x2={made.px(chosen.x)} y1="0" y2={H} className="vr-cursor" />}
    </svg>
    <div className="vr-axis"><span>{formatX(made.from)}</span><span>{formatX((made.from + made.to) / 2)}</span><span>{formatX(made.to)}</span></div></figure>;
}
export function Bars({ label, bars, format, chosen, onPick }: { label: string; bars: Array<{ key: string; name: string; value: number; now?: boolean }>; format(value: number): string; chosen?: string; onPick?(key: string): void }) {
  // Con muchas barras sólo caben algunas fechas, siempre contando desde la última.
  const most = Math.max(...bars.map(({ value }) => value), 1e-9), step = Math.ceil(bars.length / 8) * (bars.length > 8 ? 1.5 : 1);
  return <div className="vr-bars" role="list" aria-label={label}>{bars.map(({ key, name, value, now }, index) => <button type="button" role="listitem" key={key} aria-label={`${name}: ${format(value)}`} className={`${now ? 'is-now' : ''}${chosen === key ? ' is-chosen' : ''}`} onClick={() => onPick?.(key)}><span>{value && (chosen ? chosen === key : now) ? format(value) : ''}</span><i style={{ height: `calc((100% - 46px) * ${Math.max(value ? .04 : .015, value / most).toFixed(3)})` }} /><small>{(bars.length - 1 - index) % step === 0 ? name : ''}</small></button>)}</div>;
}
export const isGps = (sport: RunSportId): boolean => RUN_SPORTS[sport].gps;
/** Lo más nuevo, fuera de una pantalla. */
export const nowRuns = (): RunRecords => runState().records;
export function useEveryMinute(): number { const [now, setNow] = useState(() => Date.now()); useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(timer); }, []); return now; }
