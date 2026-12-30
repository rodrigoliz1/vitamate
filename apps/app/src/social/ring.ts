import { workoutHaptics } from '../services/workoutActivity';

/** Tonos propios hechos con notas, sin archivos: uno para quien llama y otro para quien recibe. */
let context: AudioContext | null = null;
let timer = 0;

function note(at: number, frequency: number, length: number, volume: number): void {
  if (!context) return;
  const sound = context.createOscillator();
  const level = context.createGain();
  sound.type = 'sine';
  sound.frequency.value = frequency;
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(volume, at + .015);
  level.gain.exponentialRampToValueAtTime(.0001, at + length);
  sound.connect(level).connect(context.destination);
  sound.start(at);
  sound.stop(at + length);
}
const TUNE = [659.25, 830.61, 987.77, 830.61];
function play(kind: 'in' | 'out'): void {
  if (kind === 'in') workoutHaptics.set();
  if (!context || context.state !== 'running') return;
  const now = context.currentTime + .02;
  if (kind === 'out') { note(now, 392, .9, .06); note(now + .02, 493.88, .9, .05); return; }
  TUNE.forEach((frequency, index) => { note(now + index * .17, frequency, .5, .2); note(now + index * .17, frequency * 2, .3, .05); });
}

export const ring = {
  start(kind: 'in' | 'out'): void {
    ring.stop();
    const every = kind === 'in' ? 2_200 : 3_200;
    try { context = new AudioContext(); void context.resume().then(() => play(kind)).catch(() => undefined); } catch { context = null; }
    if (kind === 'in') workoutHaptics.set();
    timer = window.setInterval(() => play(kind), every);
  },
  stop(): void { window.clearInterval(timer); timer = 0; void context?.close().catch(() => undefined); context = null; },
};
