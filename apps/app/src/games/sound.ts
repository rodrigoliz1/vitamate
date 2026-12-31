import { workoutHaptics } from '../services/workoutActivity';

/** Sonidos cortos hechos con notas. Respetan el botón de silencio y no cortan la música que venga sonando. */
const KEY = 'vitamate.games.sound';
let context: AudioContext | null = null;
export const soundOn = (): boolean => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSound = (on: boolean): void => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* Sin almacenamiento, sólo dura esta visita. */ } };
const session = () => (navigator as Navigator & { audioSession?: { type: string } }).audioSession;

function note(frequency: number, at: number, length: number, volume: number, type: OscillatorType = 'sine', to = frequency): void {
  if (!context) return;
  const sound = context.createOscillator();
  const level = context.createGain();
  const start = context.currentTime + at;
  sound.type = type;
  sound.frequency.setValueAtTime(frequency, start);
  sound.frequency.exponentialRampToValueAtTime(to, start + length);
  level.gain.setValueAtTime(volume, start);
  level.gain.exponentialRampToValueAtTime(.0001, start + length);
  sound.connect(level).connect(context.destination);
  sound.start(start);
  sound.stop(start + length);
}
/** Roce de papel o golpe seco: ruido corto por un filtro. */
function rub(at: number, length: number, volume: number, tone: number, to = tone): void {
  if (!context) return;
  const size = Math.ceil(context.sampleRate * length);
  const buffer = context.createBuffer(1, size, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < size; index += 1) data[index] = (Math.random() * 2 - 1) * Math.sin(Math.PI * Math.min(1, index / size * 1.02)) ** 1.5;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const level = context.createGain();
  const start = context.currentTime + at;
  source.buffer = buffer;
  filter.type = 'bandpass'; filter.Q.value = .8;
  filter.frequency.setValueAtTime(tone, start); filter.frequency.exponentialRampToValueAtTime(to, start + length);
  level.gain.value = volume;
  source.connect(filter).connect(level).connect(context.destination);
  source.start(start);
}
const click = (at: number, volume = .06) => { note(3_100, at, .03, volume, 'triangle', 2_300); note(4_600, at + .004, .02, volume * .5, 'sine', 3_900); };
type Effect = 'place' | 'take' | 'slide' | 'card' | 'bad' | 'turn' | 'win' | 'lose' | 'tick' | 'chip' | 'flip' | 'stack' | 'knock' | 'gain';
const PLAY: Record<Effect, () => void> = {
  place: () => { note(420, 0, .07, .16, 'triangle', 180); }, take: () => { note(300, 0, .09, .2, 'triangle', 110); note(620, .04, .06, .08, 'triangle', 300); }, slide: () => { note(260, 0, .09, .08, 'sine', 340); },
  card: () => { rub(0, .16, .2, 2_400, 4_800); rub(.13, .035, .16, 1_100); }, flip: () => { rub(0, .07, .2, 3_200, 1_800); rub(.07, .04, .2, 1_200); },
  knock: () => { note(190, 0, .06, .2, 'triangle', 120); note(190, .13, .06, .17, 'triangle', 120); }, stack: () => { [0, .05, .09, .14, .18].forEach((at) => click(at, .045)); }, gain: () => { [659, 880, 1_175].forEach((tone, index) => note(tone, index * .09, .3, .08)); },
  bad: () => { note(170, 0, .16, .12, 'triangle', 130); }, turn: () => { note(660, 0, .12, .07); note(880, .1, .18, .07); },
  chip: () => { click(0); click(.055, .05); click(.12, .035); },
  win: () => { [523, 659, 784, 1047].forEach((tone, index) => note(tone, index * .11, .4, .12)); }, lose: () => { note(392, 0, .3, .1); note(330, .18, .45, .1); }, tick: () => { note(720, 0, .035, .06, 'triangle'); },
};
/** Sin golpecito en la mano: suenan muchas veces seguidas. */
const QUIET: readonly Effect[] = ['tick', 'slide', 'card', 'flip', 'stack', 'knock'];
export function sound(effect: Effect): void {
  if (effect === 'win') workoutHaptics.done(); else if (effect === 'take') workoutHaptics.set(); else if (!QUIET.includes(effect)) workoutHaptics.tap();
  if (!soundOn()) return;
  try {
    const audio = session();
    if (!context) { if (audio) audio.type = 'ambient'; context = new AudioContext(); }
    if (context.state === 'running') PLAY[effect](); else void context.resume().then(() => PLAY[effect]()).catch(() => undefined);
  } catch { /* Un sonido que falla nunca detiene el juego. */ }
}
/** Al salir del juego se devuelve el audio a como estaba: lo usan las llamadas y las notas de voz. */
export function closeSound(): void { void context?.close().catch(() => undefined); context = null; const audio = session(); if (audio) audio.type = 'auto'; }
