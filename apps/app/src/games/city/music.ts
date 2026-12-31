/** Música de VITACITY: acordes suaves y unas notas sueltas, hechos en el momento. Nunca corta lo que ya venga sonando. */
const CHORDS = [[220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63], [261.63, 329.63, 392, 493.88], [196, 246.94, 293.66, 392]];
const BAR = 3.2;
let context: AudioContext | null = null;
let out: GainNode | null = null;
let timer = 0;
let bar = 0;
let next = 0;
function tone(frequency: number, at: number, length: number, volume: number, type: OscillatorType, rise: number): void {
  if (!context || !out) return;
  const sound = context.createOscillator();
  const level = context.createGain();
  sound.type = type; sound.frequency.value = frequency;
  level.gain.setValueAtTime(.0001, at); level.gain.linearRampToValueAtTime(volume, at + rise); level.gain.exponentialRampToValueAtTime(.0001, at + length);
  sound.connect(level).connect(out); sound.start(at); sound.stop(at + length);
}
function write(): void {
  if (!context) return;
  // Se escribe poco a poco, siempre un compás por delante.
  while (next < context.currentTime + BAR) {
    const chord = CHORDS[bar % CHORDS.length];
    chord.forEach((frequency) => tone(frequency, next, BAR * 1.15, .035, 'sine', .9));
    tone(chord[0] / 2, next, BAR * .9, .06, 'triangle', .05); tone(chord[0] / 2, next + BAR / 2, BAR * .4, .035, 'triangle', .03);
    [0, 1.5, 2, 3, 4.5, 6].forEach((beat, index) => { if ((bar + index) % 4 !== 3) tone(chord[(bar + index * 2) % 4] * 2, next + beat * BAR / 8, .5, .022, 'triangle', .008); });
    bar += 1; next += BAR;
  }
}
export function startMusic(): void {
  if (context) return;
  try {
    context = new AudioContext(); out = context.createGain(); out.gain.value = .55; out.connect(context.destination);
    next = context.currentTime + .15; write(); timer = window.setInterval(write, 1_000);
    void context.resume().catch(() => undefined);
  } catch { context = null; }
}
export function stopMusic(): void { window.clearInterval(timer); void context?.close().catch(() => undefined); context = null; out = null; }
/** Con la app en segundo plano no suena; al volver sigue. */
export function restMusic(rest: boolean): void { if (!context) return; if (rest) void context.suspend(); else { next = Math.max(next, context.currentTime + .1); void context.resume().catch(() => undefined); } }
