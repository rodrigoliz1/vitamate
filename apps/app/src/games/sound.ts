import { workoutHaptics } from '../services/workoutActivity';

/** Sonidos cortos hechos con notas. Respetan el botón de silencio y no cortan la música que venga sonando. */
const KEY = 'vitamate.games.sound';
let context: AudioContext | null = null;
export const soundOn = (): boolean => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSound = (on: boolean): void => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* Sin almacenamiento, sólo dura esta visita. */ } };
/** Vibración y música de los juegos: cada una se apaga por su cuenta. */
const flag = (key: string) => ({ on: (): boolean => { try { return localStorage.getItem(key) !== 'off'; } catch { return true; } }, set: (on: boolean): void => { try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* Sólo dura esta visita. */ } } });
export const buzz = flag('vitamate.games.buzz');
export const tune = flag('vitamate.games.music');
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
type Effect = 'place' | 'take' | 'slide' | 'card' | 'bad' | 'turn' | 'win' | 'lose' | 'tick' | 'chip' | 'flip' | 'stack' | 'knock' | 'gain'
  | 'cityTurn' | 'cityDice' | 'cityStep' | 'cityBuy' | 'cityCoins' | 'cityRent' | 'cityBank' | 'cityPot' | 'cityCard' | 'cityDeal' | 'cityBuild' | 'cityJail' | 'cityFree' | 'cityGavel' | 'cityBid' | 'cityBroke' | 'cityWin' | 'cityLose';
/** Una moneda: dos parciales metálicos que se apagan. */
const coin = (at: number, volume = .05, high = 1) => { note(2_093 * high, at, .16, volume, 'square', 2_093 * high); note(3_136 * high, at + .045, .3, volume * .8, 'sine'); };
const bell = (tone: number, at: number, volume = .09, length = .7) => { note(tone, at, length, volume); note(tone * 2.76, at, length * .5, volume * .35); };
const PLAY: Record<Effect, () => void> = {
  place: () => { note(420, 0, .07, .16, 'triangle', 180); }, take: () => { note(300, 0, .09, .2, 'triangle', 110); note(620, .04, .06, .08, 'triangle', 300); }, slide: () => { note(260, 0, .09, .08, 'sine', 340); },
  card: () => { rub(0, .16, .2, 2_400, 4_800); rub(.13, .035, .16, 1_100); }, flip: () => { rub(0, .07, .2, 3_200, 1_800); rub(.07, .04, .2, 1_200); },
  knock: () => { note(190, 0, .06, .2, 'triangle', 120); note(190, .13, .06, .17, 'triangle', 120); }, stack: () => { [0, .05, .09, .14, .18].forEach((at) => click(at, .045)); }, gain: () => { [659, 880, 1_175].forEach((tone, index) => note(tone, index * .09, .3, .08)); },
  bad: () => { note(170, 0, .16, .12, 'triangle', 130); }, turn: () => { note(660, 0, .12, .07); note(880, .1, .18, .07); },
  chip: () => { click(0); click(.055, .05); click(.12, .035); },
  // VITACITY: cada acción de la ciudad tiene su propio sonido.
  cityTurn: () => { bell(784, 0, .07, .4); bell(1_175, .12, .07, .6); },
  cityDice: () => { [0, .07, .15, .21, .33, .42, .56, .66].forEach((at, index) => { rub(at, .035, .28 - index * .022, 1_500 + index % 3 * 420); note(260 + index % 4 * 60, at, .04, .09, 'triangle', 150); }); },
  cityStep: () => { note(520, 0, .055, .09, 'triangle', 390); rub(0, .02, .08, 2_200); },
  cityBuy: () => { rub(0, .05, .2, 900); note(170, .01, .12, .18, 'triangle', 90); [523, 659, 988].forEach((tone, index) => bell(tone, .1 + index * .08, .07, .5)); },
  cityCoins: () => { coin(0); coin(.08, .04, 1.12); },
  cityRent: () => { [0, .07, .15, .22].forEach((at, index) => coin(at, .035, 1.2 - index * .1)); note(330, .3, .2, .06, 'sine', 247); },
  cityBank: () => { coin(0, .035, .8); rub(.12, .16, .13, 700, 380); note(147, .2, .28, .13, 'sine', 98); },
  cityPot: () => { Array.from({ length: 12 }, (_, index) => coin(index * .07, .035, .85 + index % 5 * .11)); [523, 659, 784, 1_047, 1_319].forEach((tone, index) => bell(tone, .3 + index * .1, .08, .8)); },
  cityCard: () => { rub(0, .24, .22, 1_400, 5_200); [880, 1_109, 1_480, 1_760].forEach((tone, index) => bell(tone, .2 + index * .07, .045, .9)); },
  cityDeal: () => { note(196, 0, .1, .16, 'triangle', 165); note(196, .12, .1, .14, 'triangle', 165); [587, 740, 880].forEach((tone) => bell(tone, .26, .055, .8)); },
  cityBuild: () => { [0, .2, .4].forEach((at) => { note(330, at, .07, .14, 'square', 220); rub(at, .05, .2, 2_600); }); [392, 494, 587, 784].forEach((tone, index) => bell(tone, .62 + index * .09, .07, .7)); },
  cityJail: () => { [0, .16].forEach((at) => { note(620, at, .32, .06, 'square', 590); note(940, at, .24, .04, 'square', 910); }); note(98, .3, .5, .2, 'triangle', 62); },
  cityFree: () => { rub(0, .06, .16, 2_800); [494, 659, 880].forEach((tone, index) => bell(tone, .08 + index * .09, .06, .5)); },
  cityGavel: () => { [0, .19].forEach((at) => { note(240, at, .08, .26, 'triangle', 120); rub(at, .03, .2, 1_300); }); },
  cityBid: () => { note(740, 0, .07, .07, 'triangle'); note(988, .07, .12, .06, 'triangle'); },
  cityBroke: () => { [392, 349, 294, 220].forEach((tone, index) => note(tone, index * .16, .34, .09, 'triangle', tone * .94)); },
  cityWin: () => { [523, 659, 784, 1_047].forEach((tone, index) => bell(tone, index * .13, .09, .9)); [784, 1_047, 1_319, 1_568].forEach((tone) => bell(tone, .6, .055, 1.6)); [0, .1, .2, .3, .4].forEach((at, index) => coin(.75 + at, .025, 1 + index * .08)); },
  cityLose: () => { [440, 370, 311].forEach((tone, index) => bell(tone, index * .24, .07, .8)); note(110, .7, .9, .1, 'sine', 82); },
  win: () => { [523, 659, 784, 1047].forEach((tone, index) => note(tone, index * .11, .4, .12)); }, lose: () => { note(392, 0, .3, .1); note(330, .18, .45, .1); }, tick: () => { note(720, 0, .035, .06, 'triangle'); },
};
/** Sin golpecito en la mano: suenan muchas veces seguidas. */
const QUIET: readonly Effect[] = ['tick', 'slide', 'card', 'flip', 'stack', 'knock', 'cityStep', 'cityCoins', 'cityBank', 'cityBid'];
const STRONG: readonly Effect[] = ['take', 'cityDice', 'cityJail', 'cityBuild', 'cityGavel'];
const PROUD: readonly Effect[] = ['win', 'cityWin', 'cityPot', 'cityDeal'];
export function sound(effect: Effect): void {
  if (buzz.on()) { if (PROUD.includes(effect)) workoutHaptics.done(); else if (STRONG.includes(effect)) workoutHaptics.set(); else if (!QUIET.includes(effect)) workoutHaptics.tap(); }
  if (!soundOn()) return;
  try {
    const audio = session();
    if (!context) { if (audio) audio.type = 'ambient'; context = new AudioContext(); }
    if (context.state === 'running') PLAY[effect](); else void context.resume().then(() => PLAY[effect]()).catch(() => undefined);
  } catch { /* Un sonido que falla nunca detiene el juego. */ }
}
/** Al salir del juego se devuelve el audio a como estaba: lo usan las llamadas y las notas de voz. */
export function closeSound(): void { void context?.close().catch(() => undefined); context = null; const audio = session(); if (audio) audio.type = 'auto'; }
