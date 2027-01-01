/** Geometría sobre la Tierra. Sin mapas ni pantalla. */
export interface Spot { lat: number; lon: number }
const RADIUS = 6_371_008.8;
const rad = Math.PI / 180;

/** Distancia en metros por el círculo máximo (haversine). Entre dos puntos de una corrida el error frente al elipsoide es menor a 0.5 %. */
export function metersBetween(a: Spot, b: Spot): number {
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Rumbo en grados, 0 al norte. */
export function bearing(a: Spot, b: Spot): number {
  const dLon = (b.lon - a.lon) * rad;
  const y = Math.sin(dLon) * Math.cos(b.lat * rad), x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos(dLon);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
export const turn = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);
export const validSpot = (spot: Partial<Spot>): spot is Spot => Number.isFinite(spot.lat) && Number.isFinite(spot.lon) && Math.abs(spot.lat!) <= 90 && Math.abs(spot.lon!) <= 180 && !(spot.lat === 0 && spot.lon === 0);
/** Plano local en metros alrededor de un punto: suficiente para proyectar sobre una calle. */
export const planeAt = (origin: Spot) => { const k = Math.cos(origin.lat * rad) * RADIUS * rad; return (spot: Spot): [number, number] => [(spot.lon - origin.lon) * k, (spot.lat - origin.lat) * RADIUS * rad]; };

/** Punto más cercano del tramo a-b: a qué distancia queda y en qué fracción. */
export function onLeg(point: Spot, a: Spot, b: Spot): { away: number; at: number } {
  const flat = planeAt(point), [ax, ay] = flat(a), [bx, by] = flat(b);
  const dx = bx - ax, dy = by - ay, size = dx * dx + dy * dy;
  const at = size ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / size)) : 0;
  return { away: Math.hypot(ax + dx * at, ay + dy * at), at };
}
export const between = (a: Spot, b: Spot, at: number): Spot => ({ lat: a.lat + (b.lat - a.lat) * at, lon: a.lon + (b.lon - a.lon) * at });
/** Metros acumulados hasta cada punto. */
export function measure(line: readonly Spot[]): number[] { let sum = 0; return line.map((spot, index) => sum += index ? metersBetween(line[index - 1]!, spot) : 0); }
export const lengthOf = (line: readonly Spot[]): number => measure(line).at(-1) ?? 0;

/** Douglas-Peucker sin recursión: quita puntos que no cambian el dibujo. Sólo para mostrar; los cálculos usan todo. */
export function simplify<T extends Spot>(line: readonly T[], tolerance: number): T[] {
  if (line.length < 3) return [...line];
  const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, line.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    let far = 0, best = -1;
    for (let index = from + 1; index < to; index += 1) { const { away } = onLeg(line[index]!, line[from]!, line[to]!); if (away > far) { far = away; best = index; } }
    if (far > tolerance && best > 0) { keep[best] = 1; stack.push([from, best], [best, to]); }
  }
  return line.filter((_, index) => keep[index]);
}
/** Baja la precisión del dibujo hasta que quepa en `most` puntos. */
export function drawable<T extends Spot>(line: readonly T[], most = 800): T[] {
  let out = [...line];
  for (let tolerance = 1.5; out.length > most && tolerance < 5_000; tolerance *= 1.8) out = simplify(line, tolerance);
  return out;
}

// ---------- Texto compacto ----------

/** Un entero con signo en caracteres legibles; números chicos ocupan uno solo. */
export function packInt(value: number): string {
  let left = value < 0 ? -value * 2 - 1 : value * 2, out = '';
  while (left >= 32) { out += String.fromCharCode(32 + (left % 32) + 63); left = Math.floor(left / 32); }
  return out + String.fromCharCode(left + 63);
}
/** Lee los enteros de un texto. `null` viaja como un espacio. */
export function unpackInts(text: string): Array<number | null> {
  const out: Array<number | null> = [];
  let value = 0, scale = 1;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 32) { out.push(null); continue; }
    const part = code - 63;
    if (part < 0 || part > 63) throw new Error('Recorrido dañado.');
    value += (part % 32) * scale; scale *= 32;
    if (part < 32) { out.push(value % 2 ? -(value + 1) / 2 : value / 2); value = 0; scale = 1; }
  }
  return out;
}
/** Línea en el formato de polilínea de 5 decimales (≈1 m). */
export function packLine(line: readonly Spot[]): string {
  let lat = 0, lon = 0, out = '';
  for (const spot of line) { const y = Math.round(spot.lat * 1e5), x = Math.round(spot.lon * 1e5); out += packInt(y - lat) + packInt(x - lon); lat = y; lon = x; }
  return out;
}
export function unpackLine(text: string): Spot[] {
  const values = unpackInts(text), out: Spot[] = [];
  let lat = 0, lon = 0;
  for (let index = 0; index + 1 < values.length; index += 2) { lat += values[index] ?? 0; lon += values[index + 1] ?? 0; out.push({ lat: lat / 1e5, lon: lon / 1e5 }); }
  return out;
}
/** Cuadro que contiene todo, con margen en grados. */
export function boxOf(lines: ReadonlyArray<readonly Spot[]>): { south: number; north: number; west: number; east: number } | null {
  let south = 90, north = -90, west = 180, east = -180;
  for (const line of lines) for (const { lat, lon } of line) { south = Math.min(south, lat); north = Math.max(north, lat); west = Math.min(west, lon); east = Math.max(east, lon); }
  return north < south ? null : { south, north, west, east };
}
