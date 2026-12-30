import { t, translate, uiLocale, weeklyRatio, type Placement, type SocialCard, type StorySticker } from '@vitamate/domain';
import { flameSvg, medalSvg } from '../components/medalArt';
import { isPlain, paintLook, PLAIN, type FilterId, type Look } from './look';

/** Medidas de una historia. Todo lo que se dibuja usa estas unidades, en el editor y al publicar. */
export const WIDTH = 1_080;
export const HEIGHT = 1_920;

export type FontId = 'clasica' | 'redonda' | 'elegante' | 'maquina' | 'fuerte';
export const FONTS: Array<{ id: FontId; name: string; family: string; weight: number; style?: string; spacing?: number; upper?: boolean }> = [
  { id: 'clasica', name: 'Clásica', family: '-apple-system, "SF Pro Display", system-ui, sans-serif', weight: 700 },
  { id: 'redonda', name: 'Redonda', family: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif', weight: 800 },
  { id: 'elegante', name: 'Elegante', family: 'ui-serif, "New York", Georgia, serif', weight: 500, style: 'italic' },
  { id: 'maquina', name: 'Máquina', family: 'ui-monospace, "SF Mono", Menlo, "Courier New", monospace', weight: 500 },
  { id: 'fuerte', name: 'Fuerte', family: '"Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif', weight: 900, style: 'italic', upper: true },
];
export const COLORS = ['#ffffff', '#101214', '#afd83a', '#ffd23f', '#ff8a3d', '#f0503c', '#f277b4', '#8d6cf0', '#3f8efc', '#28b3a6'];
export type Back = 'none' | 'solid' | 'soft';
export interface TextStyle { text: string; font: FontId; color: string; back: Back; align: 'left' | 'center' | 'right'; size: number }
export type LayerKind =
  | { kind: 'text'; style: TextStyle }
  | { kind: 'time' | 'date'; look: number; at: number }
  | { kind: 'card'; card: SocialCard; look: number }
  | { kind: 'music'; title: string; artist: string; look: number }
  | { kind: 'mention' | 'poll' | 'question'; sticker: StorySticker };
export type Layer = Placement & LayerKind & { id: number };

const light = (color: string) => { const value = parseInt(color.slice(1), 16); return (value >> 16) * .299 + (value >> 8 & 255) * .587 + (value & 255) * .114 > 150; };
/** Color de la letra y del fondo según cómo se eligió resaltar el texto. */
export function inks({ color, back }: Pick<TextStyle, 'color' | 'back'>): { ink: string; fill: string | null } {
  if (back === 'solid') return { ink: light(color) ? '#101214' : '#ffffff', fill: color };
  if (back === 'soft') return { ink: color, fill: light(color) ? 'rgba(16, 18, 20, .55)' : 'rgba(255, 255, 255, .72)' };
  return { ink: color, fill: null };
}

const canvasOf = (width: number, height: number) => { const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(width)); canvas.height = Math.max(1, Math.round(height)); return canvas; };
const contextOf = (canvas: HTMLCanvasElement) => { const context = canvas.getContext('2d'); if (!context) throw new Error('Este dispositivo no pudo preparar la historia.'); context.imageSmoothingQuality = 'high'; return context; };

function wrap(context: CanvasRenderingContext2D, text: string, max: number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (context.measureText(next).width <= max) { line = next; continue; }
      if (line) lines.push(line);
      line = '';
      // Una palabra más ancha que la pantalla se parte.
      for (const letter of word) { if (line && context.measureText(line + letter).width > max) { lines.push(line); line = ''; } line += letter; }
    }
    return [...lines, line];
  });
}

/** Imagen de un elemento con su tamaño en unidades de historia. */
export interface Painted { canvas: HTMLCanvasElement; width: number; height: number }

function paintText(style: TextStyle, density: number): Painted {
  const font = FONTS.find(({ id }) => id === style.font) ?? FONTS[0];
  const value = `${font.style ?? 'normal'} ${font.weight} ${style.size}px ${font.family}`;
  const measure = contextOf(canvasOf(1, 1));
  measure.font = value;
  const lines = wrap(measure, font.upper ? style.text.toLocaleUpperCase(uiLocale()) : style.text, WIDTH - 150);
  const widths = lines.map((line) => measure.measureText(line).width);
  const { ink, fill } = inks(style);
  const padX = style.size * .34;
  const step = style.size * 1.24;
  const width = Math.max(...widths, 8) + padX * 2;
  const height = step * lines.length + style.size * .26;
  const canvas = canvasOf(width * density, height * density);
  const context = contextOf(canvas);
  context.scale(density, density);
  const left = (index: number) => style.align === 'left' ? padX : style.align === 'right' ? width - padX - widths[index] : (width - widths[index]) / 2;
  if (fill) {
    context.fillStyle = fill;
    context.beginPath();
    lines.forEach((line, index) => { if (line.trim()) context.roundRect(left(index) - padX, step * index, widths[index] + padX * 2, step + style.size * .26, style.size * .26); });
    context.fill();
  } else { context.shadowColor = 'rgba(0, 0, 0, .34)'; context.shadowBlur = style.size * .12 * density; context.shadowOffsetY = style.size * .02 * density; }
  context.font = value;
  context.fillStyle = ink;
  context.textBaseline = 'middle';
  lines.forEach((line, index) => context.fillText(line, left(index), step * (index + .5) + style.size * .15));
  return { canvas, width, height };
}

const chipLook = (look: number) => [{ fill: 'rgba(16, 18, 20, .72)', ink: '#ffffff', soft: 'rgba(255, 255, 255, .78)' }, { fill: '#ffffff', ink: '#101214', soft: '#5d6462' }, { fill: '#afd83a', ink: '#101214', soft: '#2f3a10' }][look % 3];
const SANS = '-apple-system, "SF Pro Display", system-ui, sans-serif';

function paintChip(kind: 'time' | 'date', look: number, at: number, density: number): Painted {
  const when = new Date(at);
  const text = kind === 'time' ? when.toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' }) : when.toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
  const size = kind === 'time' ? 118 : 60;
  const measure = contextOf(canvasOf(1, 1));
  measure.font = `700 ${size}px ${SANS}`;
  const label = text.charAt(0).toLocaleUpperCase() + text.slice(1);
  const width = measure.measureText(label).width + size * .9;
  const height = size * 1.55;
  const canvas = canvasOf(width * density, height * density);
  const context = contextOf(canvas);
  context.scale(density, density);
  const { fill, ink } = chipLook(look);
  context.fillStyle = fill;
  context.beginPath();
  context.roundRect(0, 0, width, height, size * .4);
  context.fill();
  context.font = `700 ${size}px ${SANS}`;
  context.fillStyle = ink;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, width / 2, height * .53);
  return { canvas, width, height };
}

/** Etiqueta de la música: nota, título y artista. */
function paintMusic({ title, artist, look }: { title: string; artist: string; look: number }, density: number): Painted {
  const measure = contextOf(canvasOf(1, 1));
  const fit = (text: string, font: string) => { measure.font = font; let shown = text; while (measure.measureText(shown).width > 640 && shown.length > 3) shown = `${shown.replace(/…$/, '').slice(0, -1).trimEnd()}…`; return { shown, font, width: measure.measureText(shown).width }; };
  const name = fit(title, `700 50px ${SANS}`);
  const who = fit(artist, `500 36px ${SANS}`);
  const width = Math.max(name.width, who.width) + 178;
  const height = 144;
  const canvas = canvasOf(width * density, height * density);
  const context = contextOf(canvas);
  context.scale(density, density);
  const { fill, ink, soft } = chipLook(look);
  context.fillStyle = fill;
  context.beginPath(); context.roundRect(0, 0, width, height, 40); context.fill();
  context.fillStyle = look % 3 === 0 ? '#afd83a' : ink;
  context.beginPath(); context.ellipse(57, 98, 15, 12, -.35, 0, Math.PI * 2); context.ellipse(101, 88, 15, 12, -.35, 0, Math.PI * 2); context.fill();
  context.beginPath(); context.moveTo(64, 98); context.lineTo(64, 50); context.lineTo(116, 38); context.lineTo(116, 88); context.lineTo(107, 88); context.lineTo(107, 60); context.lineTo(72, 68); context.lineTo(72, 98); context.closePath(); context.fill();
  context.textBaseline = 'alphabetic';
  context.font = name.font; context.fillStyle = ink; context.fillText(name.shown, 142, 68);
  context.font = who.font; context.fillStyle = soft; context.fillText(who.shown, 142, 112);
  return { canvas, width, height };
}

const art = new Map<string, HTMLImageElement>();
/** El dibujo de una medalla se carga una vez, antes de pintarla. */
export async function loadCardArt(card: SocialCard): Promise<void> {
  const key = JSON.stringify(card);
  if (art.has(key)) return;
  const svg = card.kind === 'streak' ? flameSvg(true, 320) : card.kind === 'trophy' ? medalSvg(card.icon, card.tier, 320) : medalSvg('sessions', 3, 320);
  const image = new Image();
  await new Promise<void>((resolve) => { image.onload = () => resolve(); image.onerror = () => resolve(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; });
  art.set(key, image);
}
function cardWords(card: SocialCard): [string, string] {
  if (card.kind === 'streak') return [card.days === 1 ? '1 día' : t`${card.days} días`, 'de racha'];
  if (card.kind === 'week') return [card.sessions >= card.target ? '¡Semana cumplida!' : t`${card.sessions} de ${card.target} entrenamientos`, 'Mi semana'];
  if (card.kind === 'workout') return [card.title, card.exercises ? t`${card.minutes} min · ${card.exercises} ejercicios` : `${card.minutes} min`];
  return [card.title, card.kind === 'guide' ? card.eyebrow : card.detail];
}
function paintCard(card: SocialCard, look: number, density: number): Painted {
  const [value, label] = cardWords(card).map(translate);
  const width = 780;
  const height = 236;
  const canvas = canvasOf(width * density, height * density);
  const context = contextOf(canvas);
  context.scale(density, density);
  const { fill, ink, soft } = chipLook(look);
  context.fillStyle = fill;
  context.beginPath();
  context.roundRect(0, 0, width, height, 56);
  context.fill();
  if (card.kind === 'week') {
    context.lineWidth = 20;
    context.lineCap = 'round';
    context.strokeStyle = soft;
    context.globalAlpha = .3;
    context.beginPath(); context.arc(122, 118, 68, 0, Math.PI * 2); context.stroke();
    context.globalAlpha = 1;
    context.strokeStyle = look % 3 === 2 ? '#101214' : '#afd83a';
    context.beginPath(); context.arc(122, 118, 68, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, weeklyRatio({ sessions: card.sessions, weeklyTarget: card.target }))); context.stroke();
    context.fillStyle = ink; context.textAlign = 'center'; context.textBaseline = 'middle'; context.font = `800 44px ${SANS}`;
    context.fillText(`${card.sessions}/${card.target}`, 122, 121);
  } else { const image = art.get(JSON.stringify(card)); if (image?.naturalWidth) context.drawImage(image, 34, 30, 176, 176); }
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  const fit = (text: string, size: number, weight: number, color: string, y: number) => {
    let value = size;
    do { context.font = `${weight} ${value}px ${SANS}`; value -= 2; } while (context.measureText(text).width > width - 280 && value > 26);
    let shown = text;
    while (context.measureText(shown).width > width - 280 && shown.length > 4) shown = `${shown.slice(0, -2).trimEnd()}…`;
    context.fillStyle = color;
    context.fillText(shown, 238, y);
  };
  fit(value, 64, 800, ink, 122);
  fit(label, 38, 500, soft, 176);
  return { canvas, width, height };
}

/** Los elementos interactivos no se pintan: se muestran encima para poder tocarlos. */
export const interactive = (layer: Layer): layer is Layer & { sticker: StorySticker } => 'sticker' in layer;
export function paintLayer(layer: Layer, density = 1): Painted | null {
  if (layer.kind === 'text') return paintText(layer.style, density);
  if (layer.kind === 'time' || layer.kind === 'date') return paintChip(layer.kind, layer.look, layer.at, density);
  if (layer.kind === 'music') return paintMusic(layer, density);
  if (layer.kind === 'card') return paintCard(layer.card, layer.look, density);
  return null;
}

// ---------- Dibujo ----------

export type Pen = 'pen' | 'marker' | 'neon' | 'eraser';
export interface Stroke { pen: Pen; color: string; size: number; points: Array<[number, number]> }
export function drawStroke(context: CanvasRenderingContext2D, { pen, color, size, points }: Stroke): void {
  if (!points.length) return;
  const path = new Path2D();
  path.moveTo(...points[0]);
  if (points.length === 1) path.lineTo(points[0][0] + .1, points[0][1]);
  for (let index = 1; index < points.length; index += 1) {
    const [x, y] = points[index];
    const next = points[index + 1];
    if (next) path.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2); else path.lineTo(x, y);
  }
  context.save();
  context.lineCap = pen === 'marker' ? 'square' : 'round';
  context.lineJoin = 'round';
  const line = (width: number, stroke: string, alpha: number) => { context.globalAlpha = alpha; context.strokeStyle = stroke; context.lineWidth = width; context.stroke(path); };
  if (pen === 'eraser') { context.globalCompositeOperation = 'destination-out'; line(size * 1.8, '#000', 1); }
  else if (pen === 'marker') line(size * 2, color, .46);
  else if (pen === 'neon') { line(size * 3.2, color, .14); line(size * 2.1, color, .26); line(size * 1.35, color, .9); line(size * .55, '#ffffff', 1); }
  else line(size, color, 1);
  context.restore();
}
export function drawStrokes(context: CanvasRenderingContext2D, strokes: Stroke[]): void {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  strokes.forEach((stroke) => drawStroke(context, stroke));
}

// ---------- Fondo e imagen final ----------

/** Dos tonos de la propia imagen, para que el espacio que sobra se vea parte de ella. */
export function edgeColors(source: HTMLCanvasElement): [string, string] {
  const probe = canvasOf(8, 8);
  const context = probe.getContext('2d', { willReadFrequently: true });
  if (!context) return ['#23282c', '#101214'];
  context.drawImage(source, 0, 0, 8, 8);
  const average = (from: number) => {
    const { data } = context.getImageData(0, from, 8, 2);
    const sum = [0, 0, 0];
    for (let at = 0; at < data.length; at += 4) for (let channel = 0; channel < 3; channel += 1) sum[channel] += data[at + channel];
    return `#${sum.map((value) => Math.round(value / 16 * .82).toString(16).padStart(2, '0')).join('')}`;
  };
  return [average(0), average(6)];
}
export const TONES: Array<[string, string]> = [['#5a7a16', '#2f4509'], ['#b0603a', '#7a3a1d'], ['#45729c', '#274a6c'], ['#8a5a86', '#5b3458'], ['#8a6d2b', '#5c4614'], ['#3d7f7c', '#1f5250'], ['#23282c', '#101214'], ['#f6d365', '#e2703a'], ['#c6e372', '#28b3a6'], ['#8d6cf0', '#f277b4']];

export interface Base { source: CanvasImageSource | null; width: number; height: number; flip?: boolean }
/** Tamaño inicial: llena la pantalla si la forma se parece; si no, se ve completa. */
export function startFrame({ width, height }: { width: number; height: number }): Placement {
  const cover = Math.max(1, (HEIGHT / WIDTH) * (width / height));
  return { x: .5, y: .5, rotation: 0, scale: cover < 1.4 ? cover : 1 };
}
function paintBackground(context: CanvasRenderingContext2D, colors: [string, string]): void {
  const shade = context.createLinearGradient(0, 0, 0, HEIGHT);
  shade.addColorStop(0, colors[0]);
  shade.addColorStop(1, colors[1]);
  context.fillStyle = shade;
  context.fillRect(0, 0, WIDTH, HEIGHT);
}
function paintBase(context: CanvasRenderingContext2D, base: Base, frame: Placement, filter: FilterId): void {
  if (!base.source) return;
  let { source } = base;
  const look: Look = { ...PLAIN, filter };
  if (!isPlain(look)) {
    const scale = Math.min(1, 2_000 / Math.max(base.width, base.height));
    const colored = canvasOf(base.width * scale, base.height * scale);
    const inner = contextOf(colored);
    inner.drawImage(source, 0, 0, colored.width, colored.height);
    paintLook(inner, look);
    source = colored;
  }
  const width = WIDTH * frame.scale;
  const height = width * base.height / base.width;
  context.save();
  context.translate(frame.x * WIDTH, frame.y * HEIGHT);
  context.rotate(frame.rotation * Math.PI / 180);
  if (base.flip) context.scale(-1, 1);
  context.drawImage(source, -width / 2, -height / 2, width, height);
  context.restore();
}
function paintLayers(context: CanvasRenderingContext2D, strokes: Stroke[], layers: Layer[]): boolean {
  let used = false;
  if (strokes.length) {
    const sheet = canvasOf(WIDTH, HEIGHT);
    drawStrokes(contextOf(sheet), strokes);
    context.drawImage(sheet, 0, 0);
    used = true;
  }
  for (const layer of layers) {
    const painted = paintLayer(layer, Math.min(3, Math.max(.6, layer.scale)));
    if (!painted) continue;
    context.save();
    context.translate(layer.x * WIDTH, layer.y * HEIGHT);
    context.rotate(layer.rotation * Math.PI / 180);
    context.scale(layer.scale, layer.scale);
    context.drawImage(painted.canvas, -painted.width / 2, -painted.height / 2, painted.width, painted.height);
    context.restore();
    used = true;
  }
  return used;
}

export interface Scene { base: Base; frame: Placement; filter: FilterId; colors: [string, string]; strokes: Stroke[]; layers: Layer[] }
/** La historia como imagen, igual a como se veía en el editor. */
export function renderScene({ base, frame, filter, colors, strokes, layers }: Scene): string {
  const canvas = canvasOf(WIDTH, HEIGHT);
  const context = contextOf(canvas);
  paintBackground(context, colors);
  paintBase(context, base, frame, filter);
  paintLayers(context, strokes, layers);
  return canvas.toDataURL('image/jpeg', .87);
}
/** Sólo lo que va encima de un video, sobre transparente. `null` si no hay nada. */
export function renderOverlay({ strokes, layers }: Pick<Scene, 'strokes' | 'layers'>): string | null {
  const canvas = canvasOf(WIDTH, HEIGHT);
  return paintLayers(contextOf(canvas), strokes, layers) ? canvas.toDataURL('image/png') : null;
}
