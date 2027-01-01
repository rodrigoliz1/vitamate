import { metersBetween, type LiveInput, type RunSample, type Spot } from '../src/run/index.js';
/** RUTAS SINTÉTICAS. No son recorridos de nadie: salen de una fórmula sobre un punto del mar. */
export const SEA: Spot = { lat: 20, lon: -110 };
export const move = (from: Spot, meters: number, heading: number): Spot => { const r = Math.PI / 180; return { lat: from.lat + Math.cos(heading * r) * meters / 111_195.08, lon: from.lon + Math.sin(heading * r) * meters / (111_195.08 * Math.cos(from.lat * r)) }; };
/** Ruido repetible. */
export const noise = (seed: number) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648 - .5; };
export interface Leg { seconds: number; speed: number; heading?: number; climb?: number }
export function synth(legs: Leg[], options: { jitter?: number; start?: Spot; t?: number; acc?: number; spd?: boolean } = {}): RunSample[] {
  let spot = options.start ?? SEA, t = options.t ?? 0, alt = 50; const rand = noise(42), out: RunSample[] = [];
  const push = (speed: number, heading: number) => { const shown = options.jitter ? move(spot, Math.abs(rand()) * 2 * options.jitter, rand() * 360) : spot; out.push({ t, ...shown, acc: options.acc ?? 5, alt: alt + (options.jitter ? rand() * 2 : 0), ...(options.spd === false ? {} : { spd: speed }), dir: heading }); };
  push(0, legs[0]?.heading ?? 90);
  for (const { seconds, speed, heading = 90, climb = 0 } of legs) for (let second = 0; second < seconds; second += 1) { t += 1; spot = move(spot, speed, heading); alt += climb; push(speed, heading); }
  return out;
}
export const inputs = (samples: RunSample[], others: LiveInput[] = []): LiveInput[] => [...samples.map((sample): LiveInput => ({ k: 's', ...sample })), ...others].sort((a, b) => a.t - b.t);
export const realLength = (samples: RunSample[]) => samples.slice(1).reduce((sum, sample, index) => sum + metersBetween(samples[index] as Spot, sample as Spot), 0);
