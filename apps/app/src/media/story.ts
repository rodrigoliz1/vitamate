import { t, translate, uiLocale, weeklyRatio, type Placement, type SocialCard, type SocialPerson, type SocialPost, type StoryMedia, type SocialStory, type StorySticker } from '@vitamate/domain';
import { drawBox, unpackLine } from '@vitamate/domain/run';
import { clock, runFormat } from '../vitarun/format';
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
  | { kind: 'post'; post: PostStamp; look: number }
  /** Historia de alguien más; `open` dice qué pasa al tocarla. */
  | { kind: 'story'; story: StoryStamp; look: number; open: 'full' | 'author' }
  | { kind: 'mention' | 'poll' | 'question'; sticker: StorySticker };
/** Publicación lista para dibujarse: sus imágenes ya se cargaron. */
export interface PostStamp { id: string; name: string; username: string; body: string; ratio: number; video: boolean; avatar: HTMLCanvasElement | null; photo: HTMLCanvasElement | null; card: SocialCard | null }
export interface StoryStamp { id: string; name: string; username: string; video: boolean; avatar: HTMLCanvasElement | null; photo: HTMLCanvasElement }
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
  if (card.kind === 'run') return;
  const svg = card.kind === 'streak' ? flameSvg(true, 320) : card.kind === 'trophy' ? medalSvg(card.icon, card.tier, 320) : medalSvg('sessions', 3, 320);
  const image = new Image();
  await new Promise<void>((resolve) => { image.onload = () => resolve(); image.onerror = () => resolve(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; });
  art.set(key, image);
}
function cardWords(card: SocialCard): [string, string] {
  if (card.kind === 'streak') return [card.days === 1 ? '1 día' : t`${card.days} días`, 'de racha'];
  if (card.kind === 'week') return [card.sessions >= card.target ? '¡Semana cumplida!' : t`${card.sessions} de ${card.target} entrenamientos`, 'Mi semana'];
  if (card.kind === 'workout') return [card.title, card.exercises ? t`${card.minutes} min · ${card.exercises} ejercicios` : `${card.minutes} min`];
  if (card.kind === 'run') return [card.title, `${runFormat(uiLocale() === 'en-US').far(card.meters)} · ${clock(card.seconds)}`];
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
  } else if (card.kind === 'run') {
    context.lineWidth = 9; context.lineCap = 'round'; context.lineJoin = 'round'; context.strokeStyle = look % 3 === 2 ? '#101214' : '#afd83a';
    for (const line of drawBox(card.lines.map(unpackLine), 176, 176, 8)) { context.beginPath(); line.forEach(([x, y], index) => index ? context.lineTo(34 + x, 30 + y) : context.moveTo(34 + x, 30 + y)); context.stroke(); }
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

// ---------- Publicación dentro de una historia ----------

const loadImage = async (url: string | null | undefined, side: number): Promise<HTMLCanvasElement | null> => {
  if (!url) return null;
  const image = new Image();
  image.crossOrigin = 'anonymous';
  // Otra dirección para no reutilizar la copia sin permiso de lectura que guardó el navegador.
  image.src = /^https?:/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}lienzo=1` : url;
  try { await image.decode(); } catch { return null; }
  const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = canvasOf(image.naturalWidth * scale, image.naturalHeight * scale);
  contextOf(canvas).drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
};
export async function stampOf(post: SocialPost): Promise<PostStamp> {
  const [avatar, photo] = await Promise.all([loadImage(post.author.avatar, 160), loadImage(post.photos[0], 1_400), post.card ? loadCardArt(post.card) : null]);
  return { id: post.id, name: post.author.name, username: post.author.username, body: post.body.trim(), ratio: Math.min(1.8, Math.max(.7, post.ratio ?? (photo ? photo.width / photo.height : 1))), video: Boolean(post.video), avatar, photo, card: post.card };
}
function clip(context: CanvasRenderingContext2D, text: string, max: number): string {
  let shown = text;
  while (context.measureText(shown).width > max && shown.length > 2) shown = `${shown.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  return shown;
}
/** La historia compartida se dibuja como se ve, con sus textos y stickers. */
export async function storyStampOf(story: SocialStory, person: SocialPerson): Promise<StoryStamp> {
  const [avatar, photo] = await Promise.all([loadImage(person.avatar, 160), publishedPhoto(story).then((image) => loadImage(image, HEIGHT))]);
  if (!photo) throw new Error('No pudimos preparar la historia. Revisa tu conexión e inténtalo de nuevo.');
  return { id: story.id, name: person.name, username: person.username, video: Boolean(story.media?.video), avatar, photo };
}
function paintFace(context: CanvasRenderingContext2D, avatar: HTMLCanvasElement | null, name: string, x: number, y: number, radius: number): void {
  context.save(); context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.clip();
  if (avatar) { const side = Math.min(avatar.width, avatar.height); context.drawImage(avatar, (avatar.width - side) / 2, (avatar.height - side) / 2, side, side, x - radius, y - radius, radius * 2, radius * 2); }
  else { context.fillStyle = '#2f4509'; context.fillRect(x - radius, y - radius, radius * 2, radius * 2); context.fillStyle = '#dff1a5'; context.font = `700 ${radius}px ${SANS}`; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(name.slice(0, 1).toUpperCase(), x, y + 2); }
  context.restore();
}
/** Cuántos aspectos tiene una historia compartida: con marco, sola y a pantalla completa. */
function paintStory(story: StoryStamp, look: number, density: number): Painted {
  const kind = look % 3;
  const width = kind === 2 ? WIDTH : 700;
  const head = kind === 0 ? 120 : 0;
  const pad = kind === 0 ? 20 : 0;
  const art = (width - pad * 2) * HEIGHT / WIDTH;
  const height = head + art + pad;
  const canvas = canvasOf(width * density, height * density);
  const context = contextOf(canvas);
  context.scale(density, density);
  if (kind !== 2) { context.beginPath(); context.roundRect(0, 0, width, height, 48); context.clip(); }
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, width, height);
  context.save();
  context.beginPath(); context.roundRect(pad, head, width - pad * 2, art, pad ? 34 : 0); context.clip();
  context.drawImage(story.photo, pad, head, width - pad * 2, art);
  if (!head) { const shade = context.createLinearGradient(0, 0, 0, 260); shade.addColorStop(0, 'rgba(16, 18, 20, .6)'); shade.addColorStop(1, 'rgba(16, 18, 20, 0)'); context.fillStyle = shade; context.fillRect(0, 0, width, 260); }
  if (story.video) {
    const middle = head + art / 2;
    context.fillStyle = 'rgba(16, 18, 20, .55)'; context.beginPath(); context.arc(width / 2, middle, 66, 0, Math.PI * 2); context.fill();
    context.fillStyle = '#ffffff'; context.beginPath(); context.moveTo(width / 2 - 20, middle - 32); context.lineTo(width / 2 + 36, middle); context.lineTo(width / 2 - 20, middle + 32); context.closePath(); context.fill();
  }
  context.restore();
  // A pantalla completa, el nombre baja para no quedar debajo del de quien comparte.
  const line = head ? 62 : kind === 2 ? 290 : 62;
  paintFace(context, story.avatar, story.name, 62, line, 34);
  context.textAlign = 'left'; context.textBaseline = 'middle'; context.font = `700 36px ${SANS}`; context.fillStyle = head ? '#101214' : '#ffffff';
  if (!head) { context.shadowColor = 'rgba(0, 0, 0, .6)'; context.shadowBlur = 10 * density; }
  context.fillText(clip(context, `@${story.username}`, width - 150), 114, line + 2);
  return { canvas, width, height };
}
function paintPost(post: PostStamp, look: number, density: number): Painted {
  const width = 820;
  const pad = 32;
  const bare = look % 3 === 2 && Boolean(post.photo);
  const [fill, ink, soft] = look % 3 === 1 ? ['#101214', '#ffffff', 'rgba(255, 255, 255, .72)'] : ['#ffffff', '#101214', '#5d6462'];
  const art = post.photo ? width / post.ratio : post.card ? 236 : 0;
  const measure = contextOf(canvasOf(1, 1));
  const size = post.photo || post.card ? 34 : 46;
  const font = `${post.photo || post.card ? 500 : 600} ${size}px ${SANS}`;
  measure.font = font;
  const all = bare ? [] : post.body ? wrap(measure, post.body.replace(/\n{2,}/g, '\n'), width - pad * 2) : [];
  const limit = post.photo || post.card ? 2 : 7;
  const lines = all.slice(0, limit);
  if (all.length > limit) lines[limit - 1] = clip(measure, `${lines[limit - 1]} …`, width - pad * 2);
  const head = bare ? 0 : 128;
  const text = lines.length ? lines.length * size * 1.32 + 44 : bare ? 0 : art ? 0 : 20;
  const height = head + art + text;
  const canvas = canvasOf(width * density, height * density);
  const context = contextOf(canvas);
  context.scale(density, density);
  context.beginPath(); context.roundRect(0, 0, width, height, 44); context.clip();
  context.fillStyle = fill; context.fillRect(0, 0, width, height);
  if (post.photo) {
    const scale = Math.max(width / post.photo.width, art / post.photo.height);
    context.save(); context.beginPath(); context.rect(0, head, width, art); context.clip();
    context.drawImage(post.photo, (width - post.photo.width * scale) / 2, head + (art - post.photo.height * scale) / 2, post.photo.width * scale, post.photo.height * scale);
    context.restore();
    if (post.video) {
      context.fillStyle = 'rgba(16, 18, 20, .55)'; context.beginPath(); context.arc(width / 2, head + art / 2, 66, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#ffffff'; context.beginPath(); context.moveTo(width / 2 - 20, head + art / 2 - 32); context.lineTo(width / 2 + 36, head + art / 2); context.lineTo(width / 2 - 20, head + art / 2 + 32); context.closePath(); context.fill();
    }
  } else if (post.card) { const painted = paintCard(post.card, look % 3 === 1 ? 0 : 1, density); context.drawImage(painted.canvas, (width - painted.width) / 2, head - 6, painted.width, painted.height); }
  if (bare) {
    context.font = `650 34px ${SANS}`; context.textBaseline = 'alphabetic'; context.fillStyle = '#ffffff';
    context.shadowColor = 'rgba(0, 0, 0, .7)'; context.shadowBlur = 14 * density;
    context.fillText(clip(context, `@${post.username}`, width - pad * 2), pad, height - 30);
  } else {
    context.save(); context.beginPath(); context.arc(pad + 36, head / 2, 36, 0, Math.PI * 2); context.clip();
    if (post.avatar) { const side = Math.min(post.avatar.width, post.avatar.height); context.drawImage(post.avatar, (post.avatar.width - side) / 2, (post.avatar.height - side) / 2, side, side, pad, head / 2 - 36, 72, 72); }
    else { context.fillStyle = '#2f4509'; context.fillRect(pad, head / 2 - 36, 72, 72); context.fillStyle = '#dff1a5'; context.font = `700 36px ${SANS}`; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(post.name.slice(0, 1).toUpperCase(), pad + 36, head / 2 + 2); }
    context.restore();
    context.textAlign = 'left'; context.textBaseline = 'alphabetic';
    context.font = `700 36px ${SANS}`; context.fillStyle = ink; context.fillText(clip(context, post.name, width - 180), pad + 94, head / 2 - 2);
    context.font = `500 28px ${SANS}`; context.fillStyle = soft; context.fillText(clip(context, `@${post.username}`, width - 180), pad + 94, head / 2 + 34);
    context.font = font; context.fillStyle = ink; context.textBaseline = 'top';
    lines.forEach((line, index) => context.fillText(line, pad, head + art + (art ? 20 : 0) + index * size * 1.32));
  }
  return { canvas, width, height };
}

/** Mención, encuesta o pregunta como imagen fija, para el archivo que se guarda en Fotos. */
function paintSticker(sticker: StorySticker, density: number): Painted | null {
  if (sticker.type === 'post' || sticker.type === 'story' || (sticker.type === 'mention' && sticker.gone)) return null;
  const measure = contextOf(canvasOf(1, 1));
  const font = (weight: number, size: number) => `${weight} ${size}px ${SANS}`;
  const start = (width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const canvas = canvasOf(width * density, height * density); const context = contextOf(canvas); context.scale(density, density); context.textAlign = 'center'; context.textBaseline = 'middle'; return [canvas, context]; };
  const box = (context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number, fill: string | CanvasGradient) => { context.fillStyle = fill; context.beginPath(); context.roundRect(x, y, width, height, radius); context.fill(); };
  if (sticker.type === 'mention') {
    measure.font = font(750, 69);
    const name = `@${sticker.username}`;
    const width = measure.measureText(name).width + 86;
    const [canvas, context] = start(width, 127);
    const shade = context.createLinearGradient(0, 0, width, 0); shade.addColorStop(0, '#dff1a5'); shade.addColorStop(1, '#afd83a');
    box(context, 0, 0, width, 127, 37, shade);
    context.font = font(750, 69); context.fillStyle = '#101214'; context.fillText(name, width / 2, 66);
    return { canvas, width, height: 127 };
  }
  const width = 713;
  measure.font = font(750, 60);
  const title = sticker.question ? wrap(measure, sticker.question, width - 108) : [];
  const rows = sticker.type === 'poll' ? sticker.options : [translate('Escribe algo…')];
  const top = 54 + title.length * 71 + (title.length ? 35 : 0);
  const height = top + rows.length * 140 + (rows.length - 1) * 22 + 54;
  const [canvas, context] = start(width, height);
  box(context, 0, 0, width, height, 65, 'rgba(255, 255, 255, .96)');
  context.fillStyle = '#101214'; context.font = font(750, 60);
  title.forEach((line, index) => context.fillText(line, width / 2, 54 + 71 * (index + .5)));
  rows.forEach((row, index) => { const y = top + index * 162; box(context, 54, y, width - 108, 140, 39, 'rgba(16, 18, 20, .08)'); context.fillStyle = sticker.type === 'poll' ? '#101214' : '#5d6462'; context.font = font(650, 50); context.fillText(clip(context, row, width - 170), width / 2, y + 72); });
  return { canvas, width, height };
}

/** Los elementos interactivos no se pintan: se muestran encima para poder tocarlos. */
export const interactive = (layer: Layer): layer is Layer & { sticker: StorySticker } => 'sticker' in layer;
export function paintLayer(layer: Layer, density = 1): Painted | null {
  if (layer.kind === 'text') return paintText(layer.style, density);
  if (layer.kind === 'time' || layer.kind === 'date') return paintChip(layer.kind, layer.look, layer.at, density);
  if (layer.kind === 'music') return paintMusic(layer, density);
  if (layer.kind === 'card') return paintCard(layer.card, layer.look, density);
  if (layer.kind === 'post') return paintPost(layer.post, layer.look, density);
  if (layer.kind === 'story') return paintStory(layer.story, layer.look, density);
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
export function drawStrokes(context: CanvasRenderingContext2D, strokes: Stroke[], height = HEIGHT): void {
  context.clearRect(0, 0, WIDTH, height);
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
/** Con `all` también se dibujan menciones, encuestas y preguntas: es para guardar, no para publicar. */
function paintLayers(context: CanvasRenderingContext2D, strokes: Stroke[], layers: Layer[], all = false, tall = HEIGHT): boolean {
  let used = false;
  if (strokes.length) {
    const sheet = canvasOf(WIDTH, tall);
    drawStrokes(contextOf(sheet), strokes, tall);
    context.drawImage(sheet, 0, 0);
    used = true;
  }
  for (const layer of layers) {
    const density = Math.min(3, Math.max(.6, layer.scale));
    const painted = interactive(layer) ? all ? paintSticker(layer.sticker, density) : null : paintLayer(layer, density);
    if (!painted) continue;
    place(context, painted, layer, tall);
    used = true;
  }
  return used;
}

function place(context: CanvasRenderingContext2D, { canvas, width, height }: Painted, { x, y, rotation, scale }: Placement, tall = HEIGHT): void {
  context.save();
  context.translate(x * WIDTH, y * tall);
  context.rotate(rotation * Math.PI / 180);
  context.scale(scale, scale);
  context.drawImage(canvas, -width / 2, -height / 2, width, height);
  context.restore();
}

export interface Scene { base: Base; frame: Placement; filter: FilterId; colors: [string, string]; strokes: Stroke[]; layers: Layer[] }
/** La historia como imagen, igual a como se veía en el editor. */
export function renderScene({ base, frame, filter, colors, strokes, layers }: Scene, all = false): string {
  const canvas = canvasOf(WIDTH, HEIGHT);
  const context = contextOf(canvas);
  paintBackground(context, colors);
  paintBase(context, base, frame, filter);
  paintLayers(context, strokes, layers, all);
  return canvas.toDataURL('image/jpeg', .87);
}
/** Una foto de cualquier forma con sus dibujos y textos, a su tamaño. */
export function renderPhoto(source: HTMLCanvasElement, strokes: Stroke[], layers: Layer[]): string {
  const scale = Math.min(1, 1_920 / Math.max(source.width, source.height));
  const canvas = canvasOf(source.width * scale, source.height * scale);
  const context = contextOf(canvas);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  context.scale(canvas.width / WIDTH, canvas.width / WIDTH);
  paintLayers(context, strokes, layers, false, Math.round(WIDTH * source.height / source.width));
  return canvas.toDataURL('image/jpeg', .87);
}
/** Sólo lo que va encima de un video, sobre transparente. `null` si no hay nada. */
export function renderOverlay({ strokes, layers }: Pick<Scene, 'strokes' | 'layers'>, all = false): string | null {
  const canvas = canvasOf(WIDTH, HEIGHT);
  return paintLayers(contextOf(canvas), strokes, layers, all) ? canvas.toDataURL('image/png') : null;
}

// ---------- Guardar lo ya publicado ----------

const stickersOver = (context: CanvasRenderingContext2D, media: StoryMedia | null | undefined) => (media?.stickers ?? []).forEach((sticker) => { const painted = paintSticker(sticker, Math.min(3, Math.max(.6, sticker.scale))); if (painted) place(context, painted, sticker); });
/** Lo que va encima de un video ya publicado, con sus menciones y encuestas. */
export async function publishedOverlay(media: StoryMedia): Promise<string | null> {
  const over = await loadImage(media.overlay, HEIGHT);
  if (media.overlay && !over) throw new Error('No pudimos preparar la historia. Revisa tu conexión e inténtalo de nuevo.');
  if (!over && !media.stickers?.length) return null;
  const canvas = canvasOf(WIDTH, HEIGHT);
  const context = contextOf(canvas);
  if (over) context.drawImage(over, 0, 0, WIDTH, HEIGHT);
  stickersOver(context, media);
  return canvas.toDataURL('image/png');
}
export async function publishedPhoto(story: SocialStory): Promise<string> {
  const photo = await loadImage(story.photo, HEIGHT);
  if (story.photo && !photo) throw new Error('No pudimos preparar la historia. Revisa tu conexión e inténtalo de nuevo.');
  const canvas = canvasOf(WIDTH, HEIGHT);
  const context = contextOf(canvas);
  paintBackground(context, photo ? edgeColors(photo) : TONES[story.tone] ?? TONES[0]);
  if (photo) { const scale = (story.media ? Math.max : Math.min)(WIDTH / photo.width, HEIGHT / photo.height); context.drawImage(photo, (WIDTH - photo.width * scale) / 2, (HEIGHT - photo.height * scale) / 2, photo.width * scale, photo.height * scale); }
  // Las historias sin editor guardan su texto aparte; en las demás ya va en la imagen.
  if (!story.media && story.body) { const painted = paintText({ text: story.body, font: 'clasica', color: '#ffffff', back: photo ? 'soft' : 'none', align: 'center', size: photo ? 48 : 84 }, 1); place(context, painted, { x: .5, y: photo ? .88 : .5, rotation: 0, scale: 1 }); }
  stickersOver(context, story.media);
  return canvas.toDataURL('image/jpeg', .92);
}
