/** Sonidos y vibración propios de VITALEARN y VitaLingo, hechos con notas. Se apagan en sus ajustes. */
import { workoutHaptics } from '../services/workoutActivity';

let context: AudioContext | null = null;
let out: AudioNode | null = null;
/** Todo pasa por un compresor: muchas notas juntas no truenan. */
function open(): AudioContext {
  if (!context || context.state === 'closed') { context = new AudioContext(); const press = context.createDynamicsCompressor(); press.connect(context.destination); out = press; }
  if (context.state !== 'running') void context.resume().catch(() => undefined); // iOS lo pausa tras una llamada o al grabar.
  return context;
}
interface Note { length?: number; volume?: number; type?: OscillatorType; /** Frecuencia a la que se desliza. */ to?: number }
function tone(frequency: number, at: number, { length = .32, volume = .07, type = 'sine', to }: Note = {}): void {
  const audio = open(), start = audio.currentTime + at;
  const wave = audio.createOscillator(), level = audio.createGain();
  wave.type = type; wave.frequency.setValueAtTime(frequency, start);
  if (to) wave.frequency.exponentialRampToValueAtTime(to, start + length * .8);
  level.gain.setValueAtTime(.0001, start); level.gain.exponentialRampToValueAtTime(volume, start + .012); level.gain.exponentialRampToValueAtTime(.0001, start + length);
  wave.connect(level).connect(out!); wave.start(start); wave.stop(start + length + .02);
}
/** Campanita: la nota y dos armónicos que se apagan antes. */
const bell = (frequency: number, at: number, volume = .09, length = .5) => { tone(frequency, at, { volume, length }); tone(frequency * 2, at, { volume: volume * .35, length: length * .6 }); tone(frequency * 3.01, at, { volume: volume * .14, length: length * .35 }); };
/** Soplo de fuego. */
function whoosh(at: number, length = .55, volume = .16): void {
  const audio = open(), start = audio.currentTime + at;
  const noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
  const data = noise.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  const source = audio.createBufferSource(), band = audio.createBiquadFilter(), level = audio.createGain();
  source.buffer = noise; band.type = 'bandpass'; band.Q.value = .9;
  band.frequency.setValueAtTime(260, start); band.frequency.exponentialRampToValueAtTime(1_900, start + length * .5); band.frequency.exponentialRampToValueAtTime(380, start + length);
  level.gain.setValueAtTime(.0001, start); level.gain.exponentialRampToValueAtTime(volume, start + length * .4); level.gain.exponentialRampToValueAtTime(.0001, start + length);
  source.connect(band).connect(level).connect(out!); source.start(start);
}
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
const C5 = 523.25, E5 = 659.26, G5 = 783.99, C6 = 1_046.5, E6 = 1_318.5, G6 = 1_568, C7 = 2_093;

export type Sound = 'tap' | 'right' | 'wrong' | 'cheer' | 'done' | 'streak' | 'award';
const PLAY: Record<Sound, (run: number) => void> = {
  tap: () => tone(520, 0, { length: .07, volume: .035, type: 'triangle' }),
  // Con cada acierto seguido la campana sube un escalón.
  right: (run) => { const up = 2 ** (SCALE[Math.min(SCALE.length - 1, Math.max(0, run - 1))]! / 12); bell(C5 * up, 0, .08, .3); bell(G5 * up, .085, .1, .5); },
  wrong: () => { tone(330, 0, { type: 'triangle', volume: .08, length: .2 }); tone(262, .13, { type: 'triangle', volume: .08, length: .34 }); },
  // El «¡wuuu!» de Pico.
  cheer: (run) => { if (run >= 5) whoosh(0); tone(480, .04, { to: 1_500, length: .3, volume: .09, type: 'triangle' }); [E6, G6, C7].forEach((note, index) => bell(note, .32 + index * .075, .07, .45)); },
  streak: () => { whoosh(0, .8, .2); [C5, G5, C6, E6].forEach((note, index) => bell(note, .25 + index * .12, .09, .8)); },
  award: () => { [G5, C6, E6, G6].forEach((note, index) => bell(note, index * .1, .09, 1)); [C7, G6, C7].forEach((note, index) => bell(note, .55 + index * .09, .04, .7)); },
  // Fanfarria: tres notas que llaman, un acorde que abre y brillos al final.
  done: () => {
    const brass = (note: number, at: number, length: number, volume = .07) => { tone(note, at, { type: 'triangle', length, volume }); tone(note * 1.003, at, { type: 'sawtooth', length, volume: volume * .16 }); };
    brass(G5 / 2, 0, .16); brass(C5, .12, .16); brass(E5, .24, .16); brass(G5, .36, .3, .09); brass(E5, .54, .16); brass(G5, .66, .2, .09);
    for (const note of [C5 / 2, C5, E5, G5, C6]) brass(note, .84, 1.5, .065);
    [C6, E6, G6, C7, G6, C7].forEach((note, index) => bell(note, .9 + index * .09, .05, .8));
  },
};
/** `run`: aciertos seguidos, para que el sonido suba con la racha. */
export function feedback(kind: Sound, sound: boolean, run = 0): void {
  if (kind === 'tap' || kind === 'wrong') workoutHaptics.tap(); else workoutHaptics.done();
  if (!sound) return;
  try { PLAY[kind](run); } catch { /* Sin audio disponible, queda la señal visual. */ }
}
