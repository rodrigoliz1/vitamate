/** Filtros y ajustes. La vista previa y la foto final usan la misma cuenta, así lo que se ve es lo que se publica. */
type Op = ['brightness' | 'contrast' | 'saturate' | 'sepia' | 'hue-rotate', number];
export type FilterId = 'normal' | 'vivo' | 'nitido' | 'calido' | 'dorado' | 'frio' | 'suave' | 'cine' | 'retro' | 'carbon' | 'plata';
export const FILTERS: Array<{ id: FilterId; name: string; ops: Op[] }> = [
  { id: 'normal', name: 'Normal', ops: [] },
  { id: 'vivo', name: 'Vivo', ops: [['saturate', 1.38], ['contrast', 1.08]] },
  { id: 'nitido', name: 'Nítido', ops: [['contrast', 1.18], ['brightness', 1.05], ['saturate', 1.08]] },
  { id: 'calido', name: 'Cálido', ops: [['sepia', .24], ['saturate', 1.3], ['brightness', 1.04]] },
  { id: 'dorado', name: 'Dorado', ops: [['sepia', .4], ['saturate', 1.45], ['hue-rotate', -8], ['contrast', 1.05]] },
  { id: 'frio', name: 'Frío', ops: [['hue-rotate', 9], ['saturate', .88], ['brightness', 1.06], ['contrast', 1.04]] },
  { id: 'suave', name: 'Suave', ops: [['contrast', .86], ['brightness', 1.1], ['saturate', .92]] },
  { id: 'cine', name: 'Cine', ops: [['contrast', 1.2], ['saturate', .76], ['brightness', .95]] },
  { id: 'retro', name: 'Retro', ops: [['sepia', .46], ['contrast', .92], ['brightness', 1.06]] },
  { id: 'carbon', name: 'Carbón', ops: [['saturate', 0], ['contrast', 1.32], ['brightness', .95]] },
  { id: 'plata', name: 'Plata', ops: [['saturate', 0], ['contrast', .94], ['brightness', 1.12]] },
];

export type Adjustment = 'brightness' | 'contrast' | 'saturation' | 'warmth' | 'highlights' | 'shadows' | 'fade' | 'sharpness' | 'vignette';
export interface Look { filter: FilterId; strength: number; adjust: Partial<Record<Adjustment, number>> }
export const PLAIN: Look = { filter: 'normal', strength: 1, adjust: {} };

/** Tres renglones de R, G, B y desplazamiento, con valores de 0 a 1. */
export type Matrix = number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function multiply(after: Matrix, before: Matrix): Matrix {
  const out: Matrix = [];
  for (let row = 0; row < 3; row += 1) for (let column = 0; column < 4; column += 1) {
    out.push(after[row * 4] * before[column] + after[row * 4 + 1] * before[4 + column] + after[row * 4 + 2] * before[8 + column] + (column === 3 ? after[row * 4 + 3] : 0));
  }
  return out;
}
const scaleBy = (r: number, g: number, b: number, lift = 0): Matrix => [r, 0, 0, lift, 0, g, 0, lift, 0, 0, b, lift];
function toMatrix([name, value]: Op): Matrix {
  if (name === 'brightness') return scaleBy(value, value, value);
  if (name === 'contrast') return scaleBy(value, value, value, .5 - .5 * value);
  if (name === 'saturate') return [.213 + .787 * value, .715 - .715 * value, .072 - .072 * value, 0, .213 - .213 * value, .715 + .285 * value, .072 - .072 * value, 0, .213 - .213 * value, .715 - .715 * value, .072 + .928 * value, 0];
  if (name === 'sepia') {
    const rest = 1 - value;
    return [.393 + .607 * rest, .769 - .769 * rest, .189 - .189 * rest, 0, .349 - .349 * rest, .686 + .314 * rest, .168 - .168 * rest, 0, .272 - .272 * rest, .534 - .534 * rest, .131 + .869 * rest, 0];
  }
  const cos = Math.cos(value * Math.PI / 180);
  const sin = Math.sin(value * Math.PI / 180);
  return [.213 + cos * .787 - sin * .213, .715 - cos * .715 - sin * .715, .072 - cos * .072 + sin * .928, 0,
    .213 - cos * .213 + sin * .143, .715 + cos * .285 + sin * .14, .072 - cos * .072 - sin * .283, 0,
    .213 - cos * .213 - sin * .787, .715 - cos * .715 + sin * .715, .072 + cos * .928 + sin * .072, 0];
}

export function lookMatrix({ filter, strength, adjust }: Look): Matrix {
  const preset = (FILTERS.find(({ id }) => id === filter)?.ops ?? []).reduce((matrix, op) => multiply(toMatrix(op), matrix), IDENTITY);
  let matrix = IDENTITY.map((value, index) => value + (preset[index] - value) * strength);
  const { brightness = 0, contrast = 0, saturation = 0, warmth = 0, fade = 0 } = adjust;
  if (brightness) matrix = multiply(toMatrix(['brightness', 2 ** (brightness * .7)]), matrix);
  if (contrast) matrix = multiply(toMatrix(['contrast', 1 + contrast * .45]), matrix);
  if (saturation) matrix = multiply(toMatrix(['saturate', 1 + saturation]), matrix);
  if (warmth) matrix = multiply(scaleBy(1 + warmth * .13, 1 + warmth * .02, 1 - warmth * .17), matrix);
  if (fade) matrix = multiply(scaleBy(1 - fade * .3, 1 - fade * .3, 1 - fade * .3, fade * .17), matrix);
  return matrix;
}

/** Luces y sombras: mueven sólo su parte de la curva y nunca los extremos. */
export const curve = (value: number, highlights: number, shadows: number): number =>
  value + shadows * 1.5 * value * (1 - value) ** 3 + highlights * 1.5 * value ** 3 * (1 - value);

/** Para video: el mismo filtro escrito como CSS. */
export const cssFilter = (id?: string): string => (FILTERS.find((filter) => filter.id === id)?.ops ?? []).map(([name, value]) => `${name}(${value}${name === 'hue-rotate' ? 'deg' : ''})`).join(' ') || 'none';

export const isPlain = ({ filter, strength, adjust }: Look): boolean => (filter === 'normal' || !strength) && Object.values(adjust).every((value) => !value);

function sharpen(data: ImageData, amount: number): void {
  const { width, height } = data;
  const from = new Uint8ClampedArray(data.data);
  const to = data.data;
  const row = width * 4;
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const at = y * row + x * 4;
    for (let channel = at; channel < at + 3; channel += 1) to[channel] = from[channel] + amount * (from[channel] - (from[channel - 4] + from[channel + 4] + from[channel - row] + from[channel + row]) / 4);
  }
}

/** Aplica el color a todo el lienzo. La viñeta va aparte porque depende del recorte. */
export function paintLook(context: CanvasRenderingContext2D, look: Look): void {
  if (isPlain(look)) return;
  const { width, height } = context.canvas;
  const image = context.getImageData(0, 0, width, height);
  const pixels = image.data;
  const m = lookMatrix(look).map((value, index) => index % 4 === 3 ? value * 255 : value);
  const { highlights = 0, shadows = 0, sharpness = 0 } = look.adjust;
  const table = highlights || shadows ? Uint8ClampedArray.from({ length: 256 }, (_, value) => curve(value / 255, highlights, shadows) * 255) : null;
  for (let at = 0; at < pixels.length; at += 4) {
    const r = pixels[at];
    const g = pixels[at + 1];
    const b = pixels[at + 2];
    pixels[at] = m[0] * r + m[1] * g + m[2] * b + m[3];
    pixels[at + 1] = m[4] * r + m[5] * g + m[6] * b + m[7];
    pixels[at + 2] = m[8] * r + m[9] * g + m[10] * b + m[11];
    if (table) { pixels[at] = table[pixels[at]]; pixels[at + 1] = table[pixels[at + 1]]; pixels[at + 2] = table[pixels[at + 2]]; }
  }
  if (sharpness > 0) sharpen(image, sharpness * 1.6);
  context.putImageData(image, 0, 0);
}

export const vignetteStops = (amount: number): Array<[number, string]> => [[.45, 'rgba(0, 0, 0, 0)'], [1, `rgba(0, 0, 0, ${(amount * .72).toFixed(3)})`]];
export function paintVignette(context: CanvasRenderingContext2D, amount = 0): void {
  if (amount <= 0) return;
  const { width, height } = context.canvas;
  const reach = Math.hypot(width, height) / 2;
  const shade = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, reach);
  vignetteStops(amount).forEach(([stop, color]) => shade.addColorStop(stop, color));
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);
}
