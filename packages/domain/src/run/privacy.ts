import type { RunPoint } from './analyze.js';
import { drawable, metersBetween, onLeg, packLine, planeAt, type Spot } from './geo.js';

/**
 * Qué parte del recorrido puede salir de la cuenta. Se aplica en el servidor: a las demás personas sólo les llega
 * el resultado, nunca las coordenadas completas.
 */
export interface PrivacyZone { id: string; name: string; lat: number; lon: number; /** Metros, de 100 a 1,600. */ radius: number }
export interface SharePrivacy { /** No se manda ningún dibujo. */ hideMap: boolean; /** Metros ocultos al empezar y al terminar. */ hideStart: number; hideEnd: number; /** Sin pulso, cadencia, potencia ni calorías. */ hideBody: boolean }
export const SHARE_PRIVACY: SharePrivacy = { hideMap: false, hideStart: 200, hideEnd: 200, hideBody: true };
export const ZONE_RADIUS = [200, 400, 800, 1_200] as const;

/**
 * El centro exacto del círculo delataría la casa: cualquiera podría trazarlo con varias corridas. Se corre un poco,
 * siempre igual para la misma zona, y el círculo crece lo mismo para seguir cubriéndola.
 */
export function blurZone(zone: PrivacyZone): PrivacyZone {
  let seed = 7;
  for (const letter of `${zone.id}:${zone.lat.toFixed(5)}:${zone.lon.toFixed(5)}`) seed = (seed * 31 + letter.charCodeAt(0)) % 1_000_003;
  const angle = seed % 360 * Math.PI / 180, shift = zone.radius * (.25 + seed % 97 / 97 * .35);
  return { ...zone, lat: zone.lat + Math.sin(angle) * shift / 111_320, lon: zone.lon + Math.cos(angle) * shift / (111_320 * Math.max(.05, Math.cos(zone.lat * Math.PI / 180))), radius: zone.radius + shift };
}
const inside = (spot: Spot, zones: readonly PrivacyZone[]) => zones.some((zone) => metersBetween(spot, zone) <= zone.radius);
/** Un tramo entre dos puntos de fuera también puede atravesar la zona. */
const crosses = (a: Spot, b: Spot, zones: readonly PrivacyZone[]) => zones.some((zone) => onLeg(zone, a, b).away <= zone.radius);

/** Trozos del recorrido que se pueden enseñar. */
export function visibleParts(points: readonly RunPoint[], zones: readonly PrivacyZone[], privacy: Pick<SharePrivacy, 'hideMap' | 'hideStart' | 'hideEnd'>): RunPoint[][] {
  const last = points.at(-1);
  if (privacy.hideMap || !last) return [];
  const blurred = zones.map(blurZone), spots = points.filter((point) => point.lat !== undefined) as Array<RunPoint & Spot>;
  const first = spots[0], end = spots.at(-1);
  const near = (spot: Spot, mark: Spot | undefined, meters: number) => Boolean(meters && mark && metersBetween(spot, mark) < meters);
  const parts: RunPoint[][] = [];
  let part: Array<RunPoint & Spot> = [];
  const close = () => { if (part.length > 1) parts.push(part); part = []; };
  for (const point of spots) {
    // Por distancia recorrida y también por cercanía: quien da vueltas a su cuadra pasa muchas veces por su puerta.
    const hidden = point.d < privacy.hideStart || last.d - point.d < privacy.hideEnd || near(point, first, privacy.hideStart) || near(point, end, privacy.hideEnd) || inside(point, blurred);
    if (hidden) { close(); continue; }
    if (part.length && (point.cut || crosses(part[part.length - 1]!, point, blurred))) close();
    part.push(point);
  }
  close();
  return parts;
}
/** El dibujo que viaja: pocos puntos y con 5 decimales. Sin horas ni velocidades: de ahí se podría deducir lo oculto. */
export const shareLines = (parts: ReadonlyArray<readonly RunPoint[]>, most = 400): string[] => parts.slice(0, 20).map((part) => packLine(drawable(part as Array<RunPoint & Spot>, Math.max(2, Math.round(most / Math.min(20, parts.length)))))).filter((line) => line.length > 4);

/** Un segmento no puede empezar, terminar ni pasar por algo oculto. */
export function touchesHidden(line: readonly Spot[], zones: readonly PrivacyZone[]): boolean {
  const blurred = zones.map(blurZone);
  return line.some((spot, index) => inside(spot, blurred) || (index > 0 && crosses(line[index - 1]!, spot, blurred)));
}
/** Dibujo sin mapa, ajustado a un cuadro. Conserva la proporción. */
export function drawBox(lines: ReadonlyArray<readonly Spot[]>, width: number, height: number, margin = 0): Array<Array<[number, number]>> {
  const all = lines.flat();
  if (!all.length) return [];
  const flat = planeAt(all[0]!), placed = lines.map((line) => line.map(flat));
  const xs = placed.flat().map(([x]) => x), ys = placed.flat().map(([, y]) => y);
  const left = xs.reduce((a, b) => Math.min(a, b)), right = xs.reduce((a, b) => Math.max(a, b)), low = ys.reduce((a, b) => Math.min(a, b)), high = ys.reduce((a, b) => Math.max(a, b));
  const scale = Math.min((width - margin * 2) / Math.max(1, right - left), (height - margin * 2) / Math.max(1, high - low));
  const dx = (width - (right - left) * scale) / 2, dy = (height - (high - low) * scale) / 2;
  return placed.map((line) => line.map(([x, y]) => [dx + (x - left) * scale, height - dy - (y - low) * scale]));
}
