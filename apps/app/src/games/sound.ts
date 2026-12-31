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
type Effect = 'place' | 'take' | 'slide' | 'card' | 'bad' | 'turn' | 'win' | 'lose' | 'tick' | 'chip';
const PLAY: Record<Effect, () => void> = {
  place: () => { note(420, 0, .07, .16, 'triangle', 180); }, take: () => { note(300, 0, .09, .2, 'triangle', 110); note(620, .04, .06, .08, 'triangle', 300); }, slide: () => { note(260, 0, .09, .08, 'sine', 340); },
  card: () => { note(900, 0, .05, .06, 'triangle', 420); note(300, .03, .06, .08, 'triangle', 160); }, bad: () => { note(170, 0, .16, .12, 'triangle', 130); }, turn: () => { note(660, 0, .12, .07); note(880, .1, .18, .07); },
  chip: () => { note(2100, 0, .04, .05, 'triangle', 1500); note(2600, .045, .05, .04, 'triangle', 1900); },
  win: () => { [523, 659, 784, 1047].forEach((tone, index) => note(tone, index * .11, .4, .12)); }, lose: () => { note(392, 0, .3, .1); note(330, .18, .45, .1); }, tick: () => { note(720, 0, .035, .06, 'triangle'); },
};
export function sound(effect: Effect): void {
  if (effect === 'win') workoutHaptics.done(); else if (effect === 'take') workoutHaptics.set(); else if (effect !== 'tick' && effect !== 'slide') workoutHaptics.tap();
  if (!soundOn()) return;
  try {
    const audio = session();
    if (!context) { if (audio) audio.type = 'ambient'; context = new AudioContext(); }
    if (context.state === 'running') PLAY[effect](); else void context.resume().then(() => PLAY[effect]()).catch(() => undefined);
  } catch { /* Un sonido que falla nunca detiene el juego. */ }
}
/** Al salir del juego se devuelve el audio a como estaba: lo usan las llamadas y las notas de voz. */
export function closeSound(): void { void context?.close().catch(() => undefined); context = null; const audio = session(); if (audio) audio.type = 'auto'; }
