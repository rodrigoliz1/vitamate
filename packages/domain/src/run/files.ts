import { validSpot, type Spot } from './geo.js';
import type { RunSportId } from './sports.js';
import type { RunSample, RunTrack } from './track.js';

/** Archivos deportivos: GPX y TCX de ida y vuelta, FIT sólo de lectura. Lo que llega es ajeno: se valida todo. */
export const RUN_FILE_LIMIT = 25_000_000;
const MAX_SAMPLES = 200_000;
export interface RunFile { name: string; at: string | null; sport: RunSportId | null; track: RunTrack | null; line: Spot[] }
const fail = (text: string): never => { throw new Error(text); };
const BROKEN = 'El archivo está dañado o no trae un recorrido.';

// Lector mínimo: sólo busca etiquetas conocidas. No interpreta entidades externas ni instrucciones del archivo.
const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (text: string) => text.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => entities[name]!).trim();
const first = (text: string, name: string): string | undefined => new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`).exec(text)?.[1];
const number = (text: string | undefined): number | undefined => { const value = text === undefined ? NaN : Number(plain(text)); return Number.isFinite(value) ? value : undefined; };
const when = (text: string | undefined): number | undefined => { const value = text === undefined ? NaN : Date.parse(plain(text)); return Number.isFinite(value) && value > Date.UTC(1990, 0) && value < Date.now() + 86_400_000 ? value : undefined; };
/** Recorre las etiquetas sin expresiones que se atoren con archivos enormes. */
function* each(text: string, name: string): Generator<{ head: string; body: string }> {
  const open = new RegExp(`<((?:\\w+:)?${name})(\\s[^>]*)?>`, 'g');
  for (let hit = open.exec(text); hit; hit = open.exec(text)) {
    if (hit[2]?.endsWith('/')) { yield { head: hit[2], body: '' }; continue; }
    const end = text.indexOf(`</${hit[1]}>`, open.lastIndex);
    if (end < 0) return;
    yield { head: hit[2] ?? '', body: text.slice(open.lastIndex, end) };
    open.lastIndex = end;
  }
}
const attribute = (head: string, name: string) => number(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`).exec(head)?.[1]);
const sane = (value: number | undefined, low: number, high: number) => value !== undefined && value >= low && value <= high ? value : undefined;
const compact = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
type Raw = Omit<RunSample, 't'> & { ms?: number };

function build(raw: Raw[], name: string, sport: RunSportId | null, laps: number[] = []): RunFile {
  const line = raw.filter((item) => validSpot(item)).map(({ lat, lon }) => ({ lat: lat!, lon: lon! }));
  const timed = raw.filter((item) => item.ms !== undefined).sort((a, b) => a.ms! - b.ms!);
  if (line.length < 2 && timed.length < 2) fail(BROKEN);
  const start = timed[0]?.ms, span = timed.length > 1 ? (timed.at(-1)!.ms! - start!) / 1_000 : 0;
  // Sin horas sirve como ruta, no como actividad: no se le inventa un tiempo.
  const good = span >= 10 && span <= 7 * 86_400 && timed.length >= line.length * .9;
  const samples = good ? timed.map(({ ms, ...sample }) => compact({ t: (ms! - start!) / 1_000, ...sample })).filter((sample, index, all) => !index || sample.t > all[index - 1]!.t) : [];
  return { name: name.slice(0, 80), at: good ? new Date(start!).toISOString() : null, sport, line, track: good ? { samples, pauses: silences(samples), laps: laps.map((ms) => (ms - start!) / 1_000).filter((t) => t > 0 && t < span), end: span } : null };
}
/** Muchos relojes dejan de grabar en pausa: un hueco largo casi sin moverse se toma como pausa. */
function silences(samples: RunSample[]): RunTrack['pauses'] {
  return samples.slice(1).flatMap((sample, index) => {
    const before = samples[index]!, seconds = sample.t - before.t;
    if (seconds < 30) return [];
    const still = before.lat === undefined || sample.lat === undefined ? (sample.odo ?? 0) - (before.odo ?? 0) < 20 : Math.hypot((sample.lat - before.lat) * 111_320, (sample.lon! - before.lon!) * 111_320 * Math.cos(sample.lat * Math.PI / 180)) < 40;
    return still ? [{ from: before.t, to: sample.t, auto: true }] : [];
  });
}
const guess = (text: string | undefined): RunSportId | null => { const name = (text ?? '').toLowerCase(); return /trail/.test(name) ? 'trail' : /run|carrera|correr/.test(name) ? 'run' : /bik|cycl|ride|cicl/.test(name) ? 'ride' : /hik|sender/.test(name) ? 'hike' : /walk|camin/.test(name) ? 'walk' : null; };

export function readGpx(text: string): RunFile {
  if (!/<(?:\w+:)?gpx[\s>]/.test(text.slice(0, 4_000))) fail('Este archivo no es GPX.');
  const raw: Raw[] = [];
  for (const tag of ['trkpt', 'rtept', 'wpt']) {
    for (const { head, body } of each(text, tag)) {
      if (raw.length >= MAX_SAMPLES) fail('El archivo trae demasiados puntos.');
      raw.push(compact({ lat: sane(attribute(head, 'lat'), -90, 90), lon: sane(attribute(head, 'lon'), -180, 180), alt: sane(number(first(body, 'ele')), -500, 9_000), ms: when(first(body, 'time')), hr: sane(number(first(body, 'hr')), 25, 240), cad: sane(number(first(body, 'cad')), 1, 250), pow: sane(number(first(body, 'power') ?? first(body, 'PowerInWatts')), 1, 2_500) }));
    }
    if (raw.length) break;
  }
  const track = first(text, 'trk') ?? first(text, 'rte') ?? text;
  const file = build(raw, plain(first(track.slice(0, 5_000), 'name') ?? '') || 'Recorrido importado', guess(first(track.slice(0, 5_000), 'type')));
  // En carrera, GPX suele traer la cadencia de una sola pierna.
  if (file.track && file.sport !== 'ride') doubleCadence(file.track.samples);
  return file;
}
function doubleCadence(samples: RunSample[]) { const values = samples.flatMap(({ cad }) => cad ?? []); if (values.length && values.reduce((a, b) => a + b, 0) / values.length < 110) samples.forEach((sample) => { if (sample.cad) sample.cad *= 2; }); }

export function readTcx(text: string): RunFile {
  if (!/TrainingCenterDatabase/.test(text.slice(0, 4_000))) fail('Este archivo no es TCX.');
  const raw: Raw[] = [], laps: number[] = [];
  for (const { body } of each(text, 'Trackpoint')) {
    if (raw.length >= MAX_SAMPLES) fail('El archivo trae demasiados puntos.');
    const spot = first(body, 'Position') ?? '', heart = first(body, 'HeartRateBpm');
    raw.push(compact({ lat: sane(number(first(spot, 'LatitudeDegrees')), -90, 90), lon: sane(number(first(spot, 'LongitudeDegrees')), -180, 180), alt: sane(number(first(body, 'AltitudeMeters')), -500, 9_000), ms: when(first(body, 'Time')), hr: sane(number(heart && first(heart, 'Value')), 25, 240), cad: sane(number(first(body, 'RunCadence') ?? first(body, 'Cadence')), 1, 250), pow: sane(number(first(body, 'Watts')), 1, 2_500), odo: sane(number(first(body, 'DistanceMeters')), 0, 2_000_000) }));
  }
  for (const hit of text.matchAll(/<Lap\s+StartTime="([^"]{10,40})"/g)) { const ms = when(hit[1]); if (ms) laps.push(ms); }
  const file = build(raw, 'Actividad importada', guess(/<Activity\s+Sport="([^"]{1,40})"/.exec(text)?.[1]), laps.slice(1));
  if (file.track) { if (file.sport !== 'ride') doubleCadence(file.track.samples); if (file.line.length > 1) file.track.samples.forEach((sample) => { delete sample.odo; }); else file.sport = file.sport === 'ride' ? 'indoor_ride' : 'treadmill'; }
  return file;
}

/** FIT: formato binario documentado públicamente por Garmin. Lee sólo registros, vueltas y deporte; lo desconocido se salta. */
export function readFit(bytes: Uint8Array): RunFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 14 || String.fromCharCode(...bytes.subarray(8, 12)) !== '.FIT') fail('Este archivo no es FIT.');
  const size = view.getUint8(0), end = Math.min(bytes.length, size + view.getUint32(4, true));
  interface Field { id: number; size: number; type: number }
  const shapes = new Map<number, { little: boolean; global: number; fields: Field[]; extra: number }>();
  const raw: Raw[] = [], laps: number[] = [];
  let at = size, clock = 0, sport: RunSportId | null = null;
  const EPOCH = Date.UTC(1989, 11, 31);
  const read = (field: Field, offset: number, little: boolean): number | undefined => {
    const kind = field.type & 0x1f;
    if (field.size === 1) { const value = kind === 1 ? view.getInt8(offset) : view.getUint8(offset); return value === (kind === 1 ? 0x7f : 0xff) ? undefined : value; }
    if (field.size === 2) { const value = kind === 3 ? view.getInt16(offset, little) : view.getUint16(offset, little); return value === (kind === 3 ? 0x7fff : 0xffff) ? undefined : value; }
    if (field.size === 4 && kind !== 8) { const value = kind === 5 ? view.getInt32(offset, little) : view.getUint32(offset, little); return value === (kind === 5 ? 0x7fffffff : 0xffffffff) ? undefined : value; }
    return undefined;
  };
  try {
    while (at < end) {
      const head = view.getUint8(at); at += 1;
      const short = (head & 0x80) !== 0, local = short ? (head >> 5) & 3 : head & 15;
      if (!short && head & 0x40) {
        const little = view.getUint8(at + 1) === 0, global = view.getUint16(at + 2, little), count = view.getUint8(at + 4);
        at += 5;
        const fields = Array.from({ length: count }, (_, index) => ({ id: view.getUint8(at + index * 3), size: view.getUint8(at + index * 3 + 1), type: view.getUint8(at + index * 3 + 2) }));
        at += count * 3;
        let extra = 0;
        if (head & 0x20) { const more = view.getUint8(at); at += 1; for (let index = 0; index < more; index += 1) extra += view.getUint8(at + index * 3 + 1); at += more * 3; }
        shapes.set(local, { little, global, fields, extra });
        continue;
      }
      const shape = shapes.get(local);
      if (!shape) return fail(BROKEN);
      const values = new Map<number, number>();
      for (const field of shape.fields) { const value = read(field, at, shape.little); if (value !== undefined) values.set(field.id, value); at += field.size; }
      at += shape.extra;
      const stamp = values.get(253);
      if (stamp !== undefined) clock = stamp; else if (short) { const low = head & 31; clock = clock - (clock & 31) + low + (low < (clock & 31) ? 32 : 0); }
      if (shape.global === 20 && clock) {
        if (raw.length >= MAX_SAMPLES) fail('El archivo trae demasiados puntos.');
        const semi = 180 / 2 ** 31, lat = values.get(0), lon = values.get(1), alt = values.get(78) ?? values.get(2), odo = values.get(5);
        raw.push(compact({ ms: EPOCH + clock * 1_000, lat: lat === undefined ? undefined : sane(lat * semi, -90, 90), lon: lon === undefined ? undefined : sane(lon * semi, -180, 180), alt: alt === undefined ? undefined : sane(alt / 5 - 500, -500, 9_000), hr: sane(values.get(3), 25, 240), cad: sane(values.get(4), 1, 250), pow: sane(values.get(7), 1, 2_500), odo: odo === undefined ? undefined : odo / 100 }));
      } else if (shape.global === 19 && clock) laps.push(EPOCH + clock * 1_000);
      else if (shape.global === 18 || shape.global === 12) { const main = values.get(shape.global === 18 ? 5 : 0), sub = values.get(shape.global === 18 ? 6 : 1); sport ??= main === 1 ? sub === 1 ? 'treadmill' : sub === 3 ? 'trail' : sub === 4 ? 'track' : 'run' : main === 2 ? sub === 6 ? 'indoor_ride' : 'ride' : main === 11 ? 'walk' : main === 17 ? 'hike' : null; }
    }
  } catch (reason) { if (!(reason instanceof RangeError) || raw.length < 2) throw reason instanceof RangeError ? new Error(BROKEN) : reason; }
  const file = build(raw, 'Actividad importada', sport, laps.slice(0, -1));
  if (file.track) { if (file.sport !== 'ride' && file.sport !== 'indoor_ride') doubleCadence(file.track.samples); if (file.line.length > 1) file.track.samples.forEach((sample) => { delete sample.odo; }); else file.sport ??= 'treadmill'; }
  return file;
}
export function readRunFile(name: string, bytes: Uint8Array): RunFile {
  if (bytes.length > RUN_FILE_LIMIT) fail('El archivo pesa más de 25 MB.');
  if (/\.fit$/i.test(name) || String.fromCharCode(...bytes.subarray(8, 12)) === '.FIT') return readFit(bytes);
  const text = new TextDecoder().decode(bytes);
  return /TrainingCenterDatabase/.test(text.slice(0, 4_000)) ? readTcx(text) : readGpx(text);
}

const escape = (text: string) => text.replace(/[&<>"']/g, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[letter]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const KIND: Record<'run' | 'walk' | 'ride', string> = { run: 'running', walk: 'walking', ride: 'cycling' };
export function writeGpx(name: string, track: RunTrack | null, at: string | null, line: readonly Spot[] = [], family: 'run' | 'walk' | 'ride' = 'run'): string {
  const head = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="VITAMATE" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">`;
  if (!track || !at) return `${head}\n<rte><name>${escape(name)}</name>\n${line.map(({ lat, lon }) => `<rtept lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`).join('\n')}\n</rte>\n</gpx>\n`;
  const start = Date.parse(at), parts: string[][] = [[]];
  let pause = 0; const pauses = [...track.pauses].sort((a, b) => a.from - b.from);
  for (const sample of track.samples) {
    if (!validSpot(sample)) continue;
    while (pause < pauses.length && pauses[pause]!.to <= sample.t) { pause += 1; parts.push([]); }
    const extra = [sample.hr && `<gpxtpx:hr>${Math.round(sample.hr)}</gpxtpx:hr>`, sample.cad && `<gpxtpx:cad>${Math.round(family === 'ride' ? sample.cad : sample.cad / 2)}</gpxtpx:cad>`].filter(Boolean).join('');
    parts.at(-1)!.push(`<trkpt lat="${sample.lat.toFixed(6)}" lon="${sample.lon.toFixed(6)}">${sample.alt === undefined ? '' : `<ele>${sample.alt.toFixed(1)}</ele>`}<time>${new Date(start + sample.t * 1_000).toISOString()}</time>${extra ? `<extensions><gpxtpx:TrackPointExtension>${extra}</gpxtpx:TrackPointExtension></extensions>` : ''}</trkpt>`);
  }
  return `${head}\n<metadata><time>${at}</time></metadata>\n<trk><name>${escape(name)}</name><type>${KIND[family]}</type>\n${parts.filter((part) => part.length).map((part) => `<trkseg>\n${part.join('\n')}\n</trkseg>`).join('\n')}\n</trk>\n</gpx>\n`;
}
export function writeTcx(track: RunTrack, at: string, meters: number, family: 'run' | 'walk' | 'ride', distanceAt: (t: number) => number): string {
  const start = Date.parse(at);
  const points = track.samples.map((sample) => `<Trackpoint><Time>${new Date(start + sample.t * 1_000).toISOString()}</Time>${validSpot(sample) ? `<Position><LatitudeDegrees>${sample.lat.toFixed(6)}</LatitudeDegrees><LongitudeDegrees>${sample.lon.toFixed(6)}</LongitudeDegrees></Position>` : ''}${sample.alt === undefined ? '' : `<AltitudeMeters>${sample.alt.toFixed(1)}</AltitudeMeters>`}<DistanceMeters>${distanceAt(sample.t).toFixed(1)}</DistanceMeters>${sample.hr ? `<HeartRateBpm><Value>${Math.round(sample.hr)}</Value></HeartRateBpm>` : ''}${sample.cad && family === 'ride' ? `<Cadence>${Math.round(sample.cad)}</Cadence>` : ''}</Trackpoint>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="${family === 'ride' ? 'Biking' : family === 'run' ? 'Running' : 'Other'}"><Id>${at}</Id><Lap StartTime="${at}"><TotalTimeSeconds>${Math.round(track.end)}</TotalTimeSeconds><DistanceMeters>${meters.toFixed(1)}</DistanceMeters><Calories>0</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>\n${points.join('\n')}\n</Track></Lap></Activity></Activities></TrainingCenterDatabase>\n`;
}
