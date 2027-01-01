import { metersBetween, validSpot } from './geo.js';
import { RUN_SPORTS, type RunSportId } from './sports.js';
import type { RunSample } from './track.js';

/**
 * Qué lecturas del GPS se creen y cuántos metros suman. Lo usan por igual la corrida en vivo y el análisis posterior.
 *
 * 1. Sin coordenadas válidas, con precisión peor a 50 m, repetida o anterior a la última: no cuenta.
 * 2. Salto: si para llegar ahí hubo que ir más rápido que lo posible en ese deporte, no cuenta. Si tres lecturas
 *    seguidas coinciden entre sí, la equivocada era la anterior: se sigue desde ahí sin sumar el salto.
 * 3. Temblor: el GPS oscila unos metros aunque nadie se mueva, y sumar cada lectura alargaría el recorrido. Se suma por trozos
 *    de 1.6 veces la precisión (entre 5 y 20 m; con buena señal, 8 m), que también es lo que evita sumar estando quieto.
 * 4. Hueco: tras más de 15 s sin señal se suma la línea recta entre los dos puntos reales, que es lo mínimo que se pudo
 *    recorrer, y se informa aparte. No se inventan puntos intermedios.
 */
export const WORST_ACCURACY = 50, GAP_SECONDS = 15;
export type Verdict = 'moved' | 'still' | 'bad' | 'jump' | 'moved-anchor' | 'gap';
export class SampleFilter {
  private anchor: RunSample | null = null;
  private last = -Infinity;
  private strays: RunSample[] = [];
  readonly sport: RunSportId;
  constructor(sport: RunSportId) { this.sport = sport; }
  private tail: RunSample | null = null;
  /** Metros ya recorridos desde el último punto contado, para que la pantalla no avance a saltos. */
  get pending(): number { return this.anchor && this.tail ? metersBetween(this.anchor as Required<RunSample>, this.tail as Required<RunSample>) : 0; }
  /** Cierra el trozo pendiente antes de una pausa o del final. */
  settle(): { sample: RunSample; meters: number; seconds: number } | null {
    const { anchor, tail, pending: meters } = this;
    this.tail = null;
    if (!anchor || !tail || meters < Math.max(3, (tail.acc ?? 5) * .6)) return null;
    this.anchor = tail; return { sample: tail, meters, seconds: tail.t - anchor.t };
  }
  /** Tras una pausa no se une con lo anterior. */
  cut(): void { this.anchor = this.tail = null; this.strays = []; }
  get at(): RunSample | null { return this.anchor; }

  add(sample: RunSample): { verdict: Verdict; meters: number; seconds: number; from: RunSample | null } {
    const no = (verdict: Verdict) => ({ verdict, meters: 0, seconds: 0, from: this.anchor });
    if (!validSpot(sample) || !(sample.acc === undefined || (sample.acc >= 0 && sample.acc <= WORST_ACCURACY)) || sample.t <= this.last) return no('bad');
    const silent = sample.t - this.last;
    this.last = sample.t;
    const from = this.anchor;
    if (!from) { this.anchor = sample; return no('moved-anchor'); }
    const meters = metersBetween(from as Required<RunSample>, sample), seconds = sample.t - from.t;
    const most = RUN_SPORTS[this.sport].max;
    // Un margen igual a la precisión: a 1 Hz, dos puntos buenos pueden diferir un par de metros.
    if (meters - Math.min(20, (sample.acc ?? 5) + (from.acc ?? 5)) > most * seconds) {
      const before = this.strays[this.strays.length - 1];
      if (before && metersBetween(before as Required<RunSample>, sample) > most * (sample.t - before.t) + 10) this.strays = [];
      this.strays.push(sample);
      if (this.strays.length < 3) return no('jump');
      this.cut(); this.anchor = sample;
      return { ...no('moved-anchor'), from: null };
    }
    this.strays = [];
    if (meters < Math.max(5, Math.min(20, (sample.acc ?? 5) * 1.6))) { this.tail = sample; return no('still'); }
    this.anchor = sample; this.tail = null;
    return { verdict: silent > GAP_SECONDS ? 'gap' : 'moved', meters, seconds, from };
  }
}
/** Mitad de la altura ganada suele ser ruido: sólo suma al superar un escalón. Barómetro, 1.5 m; GPS, 4 m. */
export class Climb {
  up = 0; down = 0;
  private mark: number | null = null;
  private recent: number[] = [];
  add(alt: number, baro: boolean): number {
    this.recent.push(alt); if (this.recent.length > (baro ? 3 : 9)) this.recent.shift();
    const level = [...this.recent].sort((a, b) => a - b)[this.recent.length >> 1]!;
    if (this.mark === null) { this.mark = level; return level; }
    const change = level - this.mark, step = baro ? 1.5 : 4;
    if (Math.abs(change) >= step) { if (change > 0) this.up += change; else this.down -= change; this.mark = level; }
    return level;
  }
}
