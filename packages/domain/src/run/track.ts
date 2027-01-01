import { packInt, unpackInts } from './geo.js';

/** Una lectura de los sensores. Lo que no se midió, no viene: nunca se rellena. */
export interface RunSample {
  /** Segundos desde que empezó la actividad. */
  t: number;
  lat?: number; lon?: number;
  /** Precisión horizontal en metros. */
  acc?: number;
  alt?: number;
  /** La altura viene del barómetro: es más fina que la del GPS. */
  baro?: boolean;
  /** Velocidad medida por el GPS, m/s. */
  spd?: number;
  /** Rumbo en grados. */
  dir?: number;
  hr?: number;
  /** Pasos o vueltas de pedal por minuto. */
  cad?: number;
  pow?: number;
  /** Metros acumulados según el podómetro, la caminadora o un sensor. Sólo en interiores. */
  odo?: number;
}
export interface RunPause { from: number; to: number; auto: boolean }
/** De dónde salió la actividad. */
export type RunSource = 'phone' | 'watch' | 'health' | 'file' | 'manual';
export interface RunTrack {
  samples: RunSample[];
  pauses: RunPause[];
  /** Momento en que se marcó cada vuelta. */
  laps: number[];
  /** Duración total, pausas incluidas. */
  end: number;
}

// Cada columna se guarda como diferencias: una hora de corrida ocupa unos 40 KB.
const COLUMNS: Array<[keyof RunSample, number]> = [['t', 10], ['lat', 1e6], ['lon', 1e6], ['acc', 1], ['alt', 10], ['spd', 10], ['dir', .2], ['hr', 1], ['cad', 1], ['pow', 1], ['odo', 10]];
export interface PackedTrack { v: 1; c: Partial<Record<string, string>>; p: Array<[number, number, 0 | 1]>; l: number[]; e: number; b?: 1 }
const tenth = (value: number) => Math.round(value * 10) / 10;

export function packTrack(track: RunTrack): PackedTrack {
  const c: PackedTrack['c'] = {};
  for (const [name, scale] of COLUMNS) {
    let last = 0, out = '', any = false;
    for (const sample of track.samples) {
      const value = sample[name];
      if (typeof value !== 'number' || !Number.isFinite(value)) { out += ' '; continue; }
      const whole = Math.round(value * scale); out += packInt(whole - last); last = whole; any = true;
    }
    if (any) c[name] = out;
  }
  return { v: 1, c, p: track.pauses.map(({ from, to, auto }) => [tenth(from), tenth(to), auto ? 1 : 0]), l: track.laps.map(tenth), e: tenth(track.end), ...(track.samples.some(({ baro }) => baro) ? { b: 1 as const } : {}) };
}
export function unpackTrack(packed: PackedTrack): RunTrack {
  const samples: RunSample[] = [];
  for (const [name, scale] of COLUMNS) {
    const text = packed.c[name];
    if (!text) continue;
    let last = 0;
    unpackInts(text).forEach((step, index) => {
      const sample = samples[index] ??= { t: 0 };
      if (step === null) return;
      last += step;
      (sample as unknown as Record<string, number>)[name] = last / scale;
    });
  }
  if (packed.b) for (const sample of samples) if (sample.alt !== undefined) sample.baro = true;
  return { samples, pauses: packed.p.map(([from, to, auto]) => ({ from, to, auto: auto === 1 })), laps: packed.l, end: packed.e };
}
/** Revisa lo que llega de fuera antes de abrirlo. */
export function isPackedTrack(value: unknown, most = 200_000): value is PackedTrack {
  const track = value as PackedTrack | null;
  return Boolean(track && track.v === 1 && track.c && typeof track.c === 'object' && Object.entries(track.c).every(([key, text]) => COLUMNS.some(([name]) => name === key) && typeof text === 'string' && text.length <= most * 7)
    && Array.isArray(track.p) && track.p.length <= 5_000 && track.p.every((pause) => Array.isArray(pause) && pause.length === 3 && pause.every(Number.isFinite) && pause[1] >= pause[0])
    && Array.isArray(track.l) && track.l.length <= 2_000 && track.l.every(Number.isFinite) && Number.isFinite(track.e) && track.e >= 0 && track.e <= 7 * 86_400);
}
