import { translate } from '@vitamate/domain';
import { drawBox, unpackLine } from '@vitamate/domain/run';
import { lockupSvg } from '../brand/lockupSvg';
import { GRAPHITE } from '../brand/paths';

export type CardSize = 'story' | 'square' | 'wide';
export type CardBack = 'map' | 'photo' | 'plain';
export const CARD_SIZES: Record<CardSize, [number, number]> = { story: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] };
export interface CardArtInput { size: CardSize; back: CardBack; /** Mapa o foto ya cargados. */ image: CanvasImageSource & { width: number; height: number } | null; lines: string[]; color: string; title: string; when: string; record: string; logo: boolean; metrics: Array<{ label: string; value: string }> }
const FONT = '-apple-system, "SF Pro Display", system-ui, sans-serif';
export const loadPicture = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(new Error(translate('No pudimos preparar la imagen.'))); image.src = url; });

/** Dibuja la tarjeta. Sólo recibe el recorrido ya recortado: lo oculto nunca llega hasta aquí. */
export async function paintRunCard({ size, back, image, lines, color, title, when, record, logo, metrics }: CardArtInput): Promise<HTMLCanvasElement> {
  const [W, H] = CARD_SIZES[size], canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const at = canvas.getContext('2d')!, wide = size === 'wide', edge = 84;
  const sky = at.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#272D31'); sky.addColorStop(1, GRAPHITE); at.fillStyle = sky; at.fillRect(0, 0, W, H);
  if (image && back !== 'plain') {
    const scale = Math.max(W / image.width, H / image.height), w = image.width * scale, h = image.height * scale;
    at.drawImage(image, (W - w) / 2, (H - h) / 2, w, h);
    const shade = wide ? at.createLinearGradient(0, 0, W, 0) : at.createLinearGradient(0, 0, 0, H);
    if (wide) { shade.addColorStop(0, 'rgba(16,18,20,.9)'); shade.addColorStop(.5, 'rgba(16,18,20,.5)'); shade.addColorStop(1, 'rgba(16,18,20,.05)'); } else { shade.addColorStop(0, 'rgba(16,18,20,.45)'); shade.addColorStop(.3, 'rgba(16,18,20,.05)'); shade.addColorStop(.55, 'rgba(16,18,20,.3)'); shade.addColorStop(1, 'rgba(16,18,20,.94)'); }
    at.fillStyle = shade; at.fillRect(0, 0, W, H);
  } else { const glow = at.createRadialGradient(W * .75, H * .2, 0, W * .75, H * .2, W); glow.addColorStop(0, `${color}33`); glow.addColorStop(1, `${color}00`); at.fillStyle = glow; at.fillRect(0, 0, W, H); }
  // El mapa ya trae su línea; sobre foto o fondo se dibuja aparte.
  if (lines.length && back !== 'map') {
    const photo = back === 'photo', box = photo ? { x: W - edge - 300, y: edge, w: 300, h: 300 } : wide ? { x: W * .52, y: edge, w: W * .48 - edge, h: H - edge * 2 } : { x: edge, y: edge + 30, w: W - edge * 2, h: size === 'story' ? H * .5 : H * .44 };
    at.lineJoin = 'round'; at.lineCap = 'round'; at.strokeStyle = color; at.lineWidth = photo ? 9 : 16; at.shadowColor = 'rgba(0,0,0,.4)'; at.shadowBlur = 24;
    for (const line of drawBox(lines.map(unpackLine), box.w, box.h, 12)) { at.beginPath(); line.forEach(([x, y], index) => index ? at.lineTo(box.x + x, box.y + y) : at.moveTo(box.x + x, box.y + y)); at.stroke(); }
    at.shadowColor = 'transparent';
  }
  const inner = wide ? W * .46 - edge : W - edge * 2, fit = (text: string, weight: number, most: number, least: number, width: number) => { let px = most; do { at.font = `${weight} ${px}px ${FONT}`; px -= 2; } while (at.measureText(text).width > width && px > least); let shown = text; while (at.measureText(shown).width > width && shown.length > 3) shown = `${shown.slice(0, -2).trimEnd()}…`; return shown; };
  at.textBaseline = 'alphabetic'; at.textAlign = 'left';
  const [first, ...rest] = metrics, columns = wide || rest.length === 4 ? 2 : Math.min(3, Math.max(1, rest.length)), rows = Math.ceil(rest.length / columns), below = logo ? edge + 96 : edge;
  let y = H - below - rows * 138 - (first ? 190 : 0) - (when ? 50 : 0) - (record ? 86 : 0);
  if (record) { const text = `★ ${record}`; at.font = `700 36px ${FONT}`; const width = Math.min(inner, at.measureText(text).width + 56); at.fillStyle = color; at.beginPath(); at.roundRect(edge, y - 76, width, 62, 31); at.fill(); at.fillStyle = '#101214'; const shown = fit(text, 700, 36, 22, width - 40); at.fillText(shown, edge + 28, y - 32); y += 22; }
  at.fillStyle = '#fff'; if (title) { const shown = fit(title, 700, 58, 36, inner); at.fillText(shown, edge, y + 20); } y += 20;
  if (when) { y += 50; at.fillStyle = 'rgba(255,255,255,.75)'; const shown = fit(when, 500, 34, 24, inner); at.fillText(shown, edge, y); }
  if (first) { y += 160; at.fillStyle = color; const shown = fit(first.value, 800, 156, 70, inner); at.fillText(shown, edge, y); }
  y += 40; const column = inner / columns;
  rest.forEach(({ label, value }, index) => { const x = edge + index % columns * column, top = y + Math.floor(index / columns) * 138; at.fillStyle = 'rgba(255,255,255,.72)'; at.fillText(fit(label, 500, 30, 20, column - 24), x, top + 34); at.fillStyle = '#fff'; at.fillText(fit(value, 700, 60, 30, column - 24), x, top + 96); });
  if (logo) { const mark = await loadPicture(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(lockupSvg())}`); at.drawImage(mark, edge, H - edge - 42, 260, 260 * 266 / 1232); }
  return canvas;
}
