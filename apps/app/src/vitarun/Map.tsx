import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { compassOutline, contract, expand, layersOutline, locateOutline } from 'ionicons/icons';
import { drawBox, unpackLine, type RunPoint, type SeriesKey, type Spot } from '@vitamate/domain/run';
import { onPhone, RunMap, type MapEvent, type MapLook, type MapPin, type MapTrack } from './native';
import { useSeen } from './ui';

export interface MapHandle { /** `fresh` empieza otro trazo: después de una pausa no se unen. */ extend(line: string, fresh?: boolean): void; camera(action: 'fit' | 'follow' | 'heading' | 'north' | 'in' | 'out'): void; cursor(spot: Spot | null): void; pencil(on: boolean): void }
interface Props extends Omit<MapLook, 'camera'> { className?: string; label?: string; camera?: 'fit' | 'follow'; /** Botones de capas, norte y tamaño. */ tools?: boolean; onEvent?(event: MapEvent): void; onFull?(): void; full?: boolean }
let count = 0;
const isDark = () => document.documentElement.dataset.theme === 'dark';

/**
 * En el iPhone, mapa de Apple; el recorrido se dibuja encima y, sin conexión, se ve sobre el fondo liso. En la web no hay un
 * servicio de mapas contratado: sólo el trazo, a escala y sin calles.
 */
export const RunMapView = forwardRef<MapHandle, Props>(function RunMapView({ className = '', label = 'Mapa del recorrido', camera = 'fit', tools, onEvent, onFull, full, ...look }, ref) {
  const seen = useSeen();
  const [own] = useState(() => { count += 1; return { id: `m${count}-${Date.now()}`, mark: 4_000 + count * 7 }; });
  const [style, setStyle] = useState<'standard' | 'satellite'>('standard');
  const ready = useRef<Promise<boolean>>(Promise.resolve(false));
  const [tail, setTail] = useState<Spot[][]>([]), [dot, setDot] = useState<Spot | null>(null);
  // Los botones van a la derecha: el recorrido se encuadra a su lado, no debajo.
  const { tracks, pins, zones, user, fixed, room = tools ? [30, 30, 30, 78] as [number, number, number, number] : undefined, light = !isDark(), lat, lon } = look;
  const drawing = JSON.stringify({ tracks, pins, zones });
  const first = useRef({ tracks, pins, zones, user, fixed, room, light, lat, lon, camera, style }); first.current = { tracks, pins, zones, user, fixed, room, light, lat, lon, camera, style };
  const tell = useRef(onEvent); tell.current = onEvent;
  const shown = useRef('');

  useEffect(() => {
    if (!onPhone || !seen) return undefined;
    let gone = false;
    const { lat: y, lon: x, room: edges, ...rest } = first.current;
    shown.current = JSON.stringify({ tracks: rest.tracks, pins: rest.pins, zones: rest.zones });
    ready.current = RunMap.create({ ...own, ...rest, tracks: rest.tracks ?? [], ...(edges ? { room: edges } : {}), ...(y === undefined || x === undefined ? {} : { lat: y, lon: x }) }).then(({ ready: ok }) => ok && !gone, () => false);
    const hear = RunMap.addListener('map', (event) => { if (event.id === own.id) tell.current?.(event); });
    return () => { gone = true; void ready.current.then(() => RunMap.remove({ id: own.id })); void hear.then((handle) => handle.remove()); };
  }, [seen, own]);
  useEffect(() => { if (!onPhone || shown.current === drawing) return; shown.current = drawing; void ready.current.then((ok) => { if (ok) void RunMap.draw({ id: own.id, tracks: first.current.tracks ?? [], pins: first.current.pins ?? [], zones: first.current.zones ?? [] }); }); }, [drawing, own]);
  const act = (work: () => Promise<unknown>) => { void ready.current.then((ok) => { if (ok) void work().catch(() => undefined); }); };
  useImperativeHandle(ref, () => ({
    extend: (line, fresh) => { if (onPhone) act(() => RunMap.extend({ id: own.id, line, fresh })); else setTail((old) => fresh || !old.length ? [...old, unpackLine(line)] : [...old.slice(0, -1), [...old.at(-1)!, ...unpackLine(line)]]); },
    camera: (action) => { if (onPhone) act(() => RunMap.camera({ id: own.id, action })); },
    cursor: (spot) => { if (onPhone) act(() => RunMap.cursor({ id: own.id, ...(spot ? { lat: spot.lat, lon: spot.lon } : {}) })); else setDot(spot); },
    pencil: (on) => { if (onPhone) act(() => RunMap.pencil({ id: own.id, on })); },
  }), [own]);

  const flip = () => { const next = style === 'standard' ? 'satellite' : 'standard'; setStyle(next); act(() => RunMap.style({ id: own.id, name: next })); };
  return <div className={`vr-map ${className}`} role="group" aria-label={label}>
    {onPhone ? <div className="vr-map-host"><div style={{ height: own.mark }} /></div> : <Trace tracks={tracks} pins={pins} zones={zones} tail={tail} dot={dot} />}
    {tools && <div className="vr-map-tools">
      {onPhone && <><button type="button" aria-label={style === 'standard' ? 'Ver satélite' : 'Ver mapa estándar'} onClick={flip}><IonIcon icon={layersOutline} /></button><button type="button" aria-label="Poner el norte arriba" onClick={() => act(() => RunMap.camera({ id: own.id, action: 'north' }))}><IonIcon icon={compassOutline} /></button><button type="button" aria-label={camera === 'follow' ? 'Centrar en mi posición' : 'Ver todo el recorrido'} onClick={() => act(() => RunMap.camera({ id: own.id, action: camera }))}><IonIcon icon={locateOutline} /></button></>}
      {onFull && <button type="button" aria-label={full ? 'Reducir mapa' : 'Ampliar mapa'} onClick={onFull}><IonIcon icon={full ? contract : expand} /></button>}
    </div>}
  </div>;
});

const SIZE = 400;
function Trace({ tracks = [], pins = [], zones = [], tail, dot }: { tracks?: MapTrack[]; pins?: MapPin[]; zones?: Array<{ lat: number; lon: number; radius: number }>; tail: Spot[][]; dot: Spot | null }) {
  const made = useMemo(() => {
    const lines = tracks.map(({ line }) => unpackLine(line)), spots: Spot[] = [...pins, ...zones];
    const all = drawBox([...lines, ...tail, ...spots.map((spot) => [spot]), ...(dot ? [[dot]] : [])], SIZE, SIZE * .7, 26);
    const next = lines.length + tail.length;
    return { lines: all.slice(0, lines.length), live: all.slice(lines.length, next), spots: all.slice(next, next + spots.length).map(([spot]) => spot!), dot: dot ? all.at(-1)![0]! : null };
  }, [tracks, pins, zones, tail, dot]);
  const text = (line: Array<[number, number]>) => line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return <svg className="vr-trace" viewBox={`0 0 ${SIZE} ${SIZE * .7}`} aria-hidden="true">
    <defs><pattern id="vr-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" /></pattern></defs><rect width="100%" height="100%" fill="url(#vr-grid)" />
    {made.lines.map((line, index) => { const track = tracks[index]!; return track.colors ? cutBy(line, track.stops!, track.colors).map(([color, part], piece) => <polyline key={`${index}-${piece}`} points={text(part)} style={{ stroke: color }} />) : <polyline key={index} points={text(line)} style={{ stroke: track.color ?? '#c6e372', opacity: track.alpha ?? 1, strokeWidth: track.width ?? 5, strokeDasharray: track.dashed ? '2 8' : undefined }} />; })}
    {made.live.map((line, index) => line.length > 1 && <polyline key={`v${index}`} points={text(line)} style={{ stroke: '#c6e372' }} />)}
    {made.spots.map(([x, y], index) => index < pins.length ? <g key={index} className={`is-${pins[index]!.kind}`}><circle cx={x} cy={y} r={pins[index]!.kind === 'km' ? 8 : 9} />{pins[index]!.text && pins[index]!.kind !== 'start' && pins[index]!.kind !== 'end' && <text x={x} y={y + 3}>{pins[index]!.text!.slice(0, 3)}</text>}</g> : <circle key={index} className="is-zone" cx={x} cy={y} r="22" />)}
    {made.dot && <circle className="is-cursor" cx={made.dot[0]} cy={made.dot[1]} r="8" />}
  </svg>;
}
/** Parte la línea en trozos de un color, según la fracción de distancia. */
function cutBy(line: Array<[number, number]>, stops: number[], colors: string[]): Array<[string, Array<[number, number]>]> {
  const lengths = line.map((spot, index) => index ? Math.hypot(spot[0] - line[index - 1]![0], spot[1] - line[index - 1]![1]) : 0), total = lengths.reduce((a, b) => a + b, 0) || 1;
  const out: Array<[string, Array<[number, number]>]> = []; let run = 0, stop = 0;
  line.forEach((spot, index) => { run += lengths[index]!; while (stop + 1 < stops.length && stops[stop + 1]! <= run / total) stop += 1; const last = out.at(-1); if (last && last[0] === colors[stop]) last[1].push(spot); else { if (last) last[1].push(spot); out.push([colors[stop]!, [spot]]); } });
  return out;
}

// ---------- Del análisis al mapa ----------

export type Paint = 'plain' | 'pace' | 'alt' | 'hr';
const SCALE = ['#5aa9e6', '#56c596', '#c6e372', '#f2b84b', '#e8674a'];
const mix = (part: number): string => { const at = Math.max(0, Math.min(.9999, part)) * (SCALE.length - 1), low = Math.floor(at), share = at - low; const [a, b] = [SCALE[low]!, SCALE[low + 1]!].map((hex) => [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16))); return `#${a!.map((value, index) => Math.round(value + (b![index]! - value) * share).toString(16).padStart(2, '0')).join('')}`; };
const KEY: Record<Exclude<Paint, 'plain'>, SeriesKey> = { pace: 'speed', alt: 'alt', hr: 'hr' };
/** Trazos para el mapa: uno por tramo sin pausa. Con `paint`, el color va de lo más bajo (azul) a lo más alto (rojo). */
export function tracksOf(points: readonly RunPoint[], paint: Paint = 'plain', pack: (line: Spot[]) => string = () => ''): MapTrack[] {
  const parts: Array<Array<RunPoint & Spot>> = [[]];
  for (const point of points) { if (point.lat === undefined) continue; if (point.cut && parts.at(-1)!.length) parts.push([]); parts.at(-1)!.push(point as RunPoint & Spot); }
  const real = parts.filter((part) => part.length > 1), share = Math.max(40, Math.floor(1_800 / Math.max(1, real.length)));
  const thin = real.map((part) => { const step = Math.max(1, Math.ceil(part.length / share)); return part.filter((_, index) => index % step === 0 || index === part.length - 1); });
  if (paint === 'plain') return thin.map((part) => ({ line: pack(part) }));
  const key = KEY[paint] as 'speed' | 'alt' | 'hr', values = points.flatMap((point) => point[key] === undefined ? [] : [point[key]!]).sort((a, b) => a - b);
  if (values.length < 5) return thin.map((part) => ({ line: pack(part) }));
  const low = values[Math.floor(values.length * .05)]!, high = values[Math.ceil(values.length * .95) - 1]!, span = Math.max(high - low, 1e-6);
  return thin.map((part) => {
    const from = part[0]!.d, length = Math.max(1, part.at(-1)!.d - from), marks = Math.min(60, part.length), colors: string[] = [], stops: number[] = [];
    for (let index = 0; index < marks; index += 1) { const point = part[Math.round(index / Math.max(1, marks - 1) * (part.length - 1))]!, value = point[key], stop = (point.d - from) / length; if (stops.length && stop <= stops.at(-1)!) continue; stops.push(stop); colors.push(value === undefined ? '#9aa3a0' : mix((value - low) / span)); }
    return colors.length > 1 ? { line: pack(part), colors, stops } : { line: pack(part) };
  });
}
export function pinsOf(points: readonly RunPoint[], size: number): MapPin[] {
  const spots = points.filter((point): point is RunPoint & Spot => point.lat !== undefined), first = spots[0], last = spots.at(-1);
  if (!first || !last) return [];
  const pins: MapPin[] = [], every = Math.max(1, Math.ceil(last.d / size / 25));
  let next = size * every;
  for (const spot of spots) if (spot.d >= next) { pins.push({ lat: spot.lat, lon: spot.lon, kind: 'km', text: String(Math.round(next / size)) }); next += size * every; }
  return [...pins, { lat: last.lat, lon: last.lon, kind: 'end', text: 'Final' }, { lat: first.lat, lon: first.lon, kind: 'start', text: 'Inicio' }];
}
export const Legend = ({ paint }: { paint: Paint }) => paint === 'plain' ? null : <p className="vr-legend"><span>{paint === 'pace' ? 'Más lento' : paint === 'alt' ? 'Más bajo' : 'Pulso bajo'}</span><i style={{ background: `linear-gradient(90deg, ${SCALE.join(', ')})` }} /><span>{paint === 'pace' ? 'Más rápido' : paint === 'alt' ? 'Más alto' : 'Pulso alto'}</span></p>;
