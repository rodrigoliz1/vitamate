/** Ambientes de VITASOUL hechos con cuentas: nada grabado, nada de terceros. Cada uno es un bucle que empata consigo mismo. */
export const SOUND_RATE = 22_050;
/** Divisible entre los periodos de olas, grillos y acordes: el final continúa donde empieza. */
export const SOUND_SECONDS = 24;

export type SoundId = 'lluvia' | 'mar' | 'rio' | 'viento' | 'fogata' | 'noche' | 'acorde' | 'rosa' | 'blanco' | 'grave';
export const SOUNDS: Array<{ id: SoundId; icon: string; name: [string, string] }> = [
  { id: 'lluvia', icon: '🌧️', name: ['Lluvia', 'Rain'] },
  { id: 'mar', icon: '🌊', name: ['Mar', 'Ocean'] },
  { id: 'rio', icon: '💧', name: ['Río', 'Stream'] },
  { id: 'viento', icon: '🍃', name: ['Viento', 'Wind'] },
  { id: 'fogata', icon: '🔥', name: ['Fogata', 'Campfire'] },
  { id: 'noche', icon: '🌙', name: ['Noche de campo', 'Night crickets'] },
  { id: 'acorde', icon: '🎐', name: ['Acorde suave', 'Soft pad'] },
  { id: 'rosa', icon: '🌫️', name: ['Ruido rosa', 'Pink noise'] },
  { id: 'blanco', icon: '⚪', name: ['Ruido blanco', 'White noise'] },
  { id: 'grave', icon: '🟤', name: ['Ruido grave', 'Brown noise'] },
];
/** Volumen de 0 a 100 por ambiente; lo que falta no suena. */
export type SoundMix = Partial<Record<SoundId, number>>;

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4_294_967_296;
  };
}
const smooth = (cut: number) => 1 - Math.exp((-2 * Math.PI * cut) / SOUND_RATE);
const TURN = 2 * Math.PI;

function noise(kind: 'blanco' | 'rosa' | 'grave', length: number, next: () => number): Float32Array {
  const out = new Float32Array(length);
  let a = 0, b = 0, c = 0, brown = 0;
  for (let i = 0; i < length; i += 1) {
    const white = next() * 2 - 1;
    if (kind === 'blanco') out[i] = white;
    else if (kind === 'rosa') {
      a = 0.99765 * a + white * 0.099046; b = 0.963 * b + white * 0.2965164; c = 0.57 * c + white * 1.0526913;
      out[i] = (a + b + c + white * 0.1848) / 4;
    } else { brown = (brown + white * 0.02) / 1.02; out[i] = brown * 3.5; }
  }
  return out;
}
/** Golpecitos que se apagan: gotas, chispas y burbujas. */
function sparks(out: Float32Array, next: () => number, count: number, length: [number, number], level: number, pitch?: [number, number]): void {
  for (let n = 0; n < count; n += 1) {
    const at = Math.floor(next() * out.length);
    const size = Math.floor((length[0] + next() * (length[1] - length[0])) * SOUND_RATE);
    const force = level * (0.25 + next() * 0.75);
    const hz = pitch ? pitch[0] + next() * (pitch[1] - pitch[0]) : 0;
    for (let i = 0; i < size; i += 1) {
      const fade = Math.exp((-5 * i) / size);
      const wave = hz ? Math.sin((TURN * hz * (1 + (0.4 * i) / size) * i) / SOUND_RATE) : next() * 2 - 1;
      const index = (at + i) % out.length;
      out[index] = out[index]! + wave * fade * force;
    }
  }
}
/** Pasa bajos cuyo corte cambia; dos vueltas para que arranque ya asentado. */
function lowpass(source: Float32Array, cut: (seconds: number) => number): Float32Array {
  const out = new Float32Array(source.length);
  let y = 0;
  for (let i = source.length - SOUND_RATE; i < source.length; i += 1) y += smooth(cut(i / SOUND_RATE)) * (source[i]! - y);
  for (let i = 0; i < source.length; i += 1) { y += smooth(cut(i / SOUND_RATE)) * (source[i]! - y); out[i] = y; }
  return out;
}

function layer(id: SoundId, length: number): Float32Array {
  const next = random(9_000 + SOUNDS.findIndex((sound) => sound.id === id) * 977);
  const wave = (period: number, seconds: number, phase = 0) => 0.5 + 0.5 * Math.sin((TURN * seconds) / period + phase);
  if (id === 'blanco' || id === 'rosa' || id === 'grave') return noise(id, length, next);
  if (id === 'lluvia') {
    const white = noise('rosa', length, next);
    const low = lowpass(white, () => 500);
    const out = white.map((value, i) => value - low[i]! * 0.7);
    sparks(out, next, SOUND_SECONDS * 90, [0.002, 0.012], 0.35);
    return out;
  }
  if (id === 'mar') {
    const base = noise('rosa', length, next);
    const out = lowpass(base, (s) => 250 + 1_500 * wave(8, s) ** 3);
    return out.map((value, i) => value * (0.18 + 0.82 * wave(8, i / SOUND_RATE) ** 2));
  }
  if (id === 'rio') {
    const base = noise('blanco', length, next);
    const low = lowpass(base, () => 400);
    const out = lowpass(base.map((value, i) => value - low[i]!), (s) => 900 + 500 * wave(3, s) * wave(0.8, s));
    sparks(out, next, SOUND_SECONDS * 22, [0.01, 0.04], 0.22, [350, 1_100]);
    return out;
  }
  if (id === 'viento') {
    const base = noise('rosa', length, next);
    const out = lowpass(base, (s) => 200 + 700 * wave(12, s) * (0.6 + 0.4 * wave(4.8, s, 1)));
    return out.map((value, i) => value * (0.4 + 0.6 * wave(12, i / SOUND_RATE)));
  }
  if (id === 'fogata') {
    const out = noise('grave', length, next).map((value) => value * 0.35);
    sparks(out, next, SOUND_SECONDS * 14, [0.001, 0.009], 0.7);
    sparks(out, next, SOUND_SECONDS, [0.01, 0.03], 0.9);
    return out;
  }
  if (id === 'noche') {
    const out = noise('grave', length, next).map((value) => value * 0.08);
    for (let i = 0; i < length; i += 1) {
      const s = i / SOUND_RATE;
      // Dos grillos: tres chirridos cortos y una pausa.
      for (const [hz, period, offset, level] of [[4_200, 1.2, 0, 0.16], [3_700, 1.6, 0.7, 0.09]] as const) {
        const beat = (s + offset) % period;
        if (beat < 0.24 && beat % 0.08 < 0.045) out[i] = out[i]! + Math.sin(TURN * hz * s) * Math.sin((Math.PI * (beat % 0.08)) / 0.045) * level;
      }
    }
    return out;
  }
  // Acorde: Do, Sol, Do y Mi, con un vaivén lento. Las frecuencias caben enteras en el bucle.
  const out = new Float32Array(length);
  for (const [hz, level, period] of [[130.8125, 0.4, 12], [196, 0.28, 8], [261.625, 0.22, 6], [329.625, 0.14, 4.8]] as const) {
    const fitted = Math.round(hz * SOUND_SECONDS) / SOUND_SECONDS;
    for (let i = 0; i < length; i += 1) { const s = i / SOUND_RATE; out[i] = out[i]! + Math.sin(TURN * fitted * s) * level * (0.55 + 0.45 * wave(period, s, hz)); }
  }
  return out;
}

const cache = new Map<SoundId, Float32Array>();
/** Un ambiente listo para repetirse y a un volumen parejo con los demás. */
export function soundLoop(id: SoundId): Float32Array {
  const saved = cache.get(id);
  if (saved) return saved;
  const length = SOUND_SECONDS * SOUND_RATE;
  const blend = SOUND_RATE / 2;
  const raw = layer(id, length);
  const out = raw.slice();
  // El principio se funde con el final para que no se oiga el salto.
  for (let i = 0; i < blend; i += 1) {
    const mix = i / blend;
    out[i] = raw[i]! * mix + raw[length - blend + i]! * (1 - mix);
  }
  const body = out.slice(0, length - blend);
  let power = 0, mean = 0;
  for (const value of body) mean += value;
  mean /= body.length;
  for (const value of body) power += (value - mean) ** 2;
  const gain = 0.14 / (Math.sqrt(power / body.length) || 1);
  const ready = body.map((value) => (value - mean) * gain);
  cache.set(id, ready);
  return ready;
}

/** La mezcla como archivo WAV: el iPhone la repite aun con la pantalla apagada. Nulo si no suena nada. */
export function mixWav(mix: SoundMix): Uint8Array<ArrayBuffer> | null {
  const parts = SOUNDS.filter((sound) => (mix[sound.id] ?? 0) > 0).map((sound) => ({ data: soundLoop(sound.id), level: Math.min(100, mix[sound.id]!) / 100 }));
  if (!parts.length) return null;
  const length = parts[0]!.data.length;
  const out = new Uint8Array(44 + length * 2);
  const view = new DataView(out.buffer);
  const word = (at: number, text: string) => [...text].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  word(0, 'RIFF'); view.setUint32(4, 36 + length * 2, true); word(8, 'WAVEfmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, SOUND_RATE, true); view.setUint32(28, SOUND_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, 'data'); view.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i += 1) {
    let value = 0;
    for (const part of parts) value += part.data[i]! * part.level;
    // Satura con suavidad: varias capas juntas no truenan.
    view.setInt16(44 + i * 2, Math.round(Math.tanh(value) * 32_000), true);
  }
  return out;
}
