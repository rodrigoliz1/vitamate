/** Sonidos y vibración propios de VITALEARN, hechos con notas. Se apagan en sus ajustes. */
import { workoutHaptics } from '../services/workoutActivity';

let context: AudioContext | null = null;
function chime(notes: number[], gap = .09, volume = .07): void {
  try {
    context ??= new AudioContext();
    void context.resume();
    notes.forEach((frequency, index) => {
      const tone = context!.createOscillator();
      const level = context!.createGain();
      const start = context!.currentTime + index * gap;
      tone.type = 'sine'; tone.frequency.value = frequency;
      level.gain.setValueAtTime(volume, start); level.gain.exponentialRampToValueAtTime(.0001, start + .32);
      tone.connect(level).connect(context!.destination);
      tone.start(start); tone.stop(start + .32);
    });
  } catch { /* Sin audio disponible, queda la señal visual. */ }
}
export function feedback(kind: 'right' | 'wrong' | 'done', sound: boolean): void {
  if (kind === 'wrong') workoutHaptics.tap(); else workoutHaptics.done();
  if (sound) chime(kind === 'right' ? [740, 1_109] : kind === 'wrong' ? [330, 294] : [523, 784, 1_047, 1_568], kind === 'done' ? .11 : .09);
}
