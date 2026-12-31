/** Recorta, pone borde y texto. Todo pasa en el teléfono y nadie analiza la imagen. */
export interface Point { x: number; y: number }
export type Shape = 'free' | 'circle' | 'heart' | 'star' | 'square';
export const SIDE = 512;
const EDGE = 11;
export const TEXT_COLORS = ['#1d2610', '#5a8a12', '#d9483f', '#2f78c4', '#8c5bd6', '#f0a010'];

const canvasOf = (width: number, height = width) => { const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(width)); canvas.height = Math.max(1, Math.round(height)); return canvas; };

/** Figura dentro de un cuadro de lado 1. */
export function shapePath(shape: Exclude<Shape, 'free'>, side: number): Path2D {
  const path = new Path2D();
  const u = (value: number) => value * side;
  if (shape === 'circle') path.arc(u(.5), u(.5), u(.48), 0, Math.PI * 2);
  else if (shape === 'square') path.roundRect(u(.04), u(.04), u(.92), u(.92), u(.16));
  else if (shape === 'heart') { path.moveTo(u(.5), u(.95)); path.bezierCurveTo(u(-.18), u(.52), u(.02), u(.06), u(.29), u(.06)); path.bezierCurveTo(u(.4), u(.06), u(.47), u(.13), u(.5), u(.22)); path.bezierCurveTo(u(.53), u(.13), u(.6), u(.06), u(.71), u(.06)); path.bezierCurveTo(u(.98), u(.06), u(1.18), u(.52), u(.5), u(.95)); path.closePath(); }
  else { for (let index = 0; index < 10; index += 1) { const radius = index % 2 ? .24 : .5; const angle = -Math.PI / 2 + index * Math.PI / 5; path[index ? 'lineTo' : 'moveTo'](u(.5 + Math.cos(angle) * radius), u(.52 + Math.sin(angle) * radius)); } path.closePath(); }
  return path;
}

/** Suaviza el trazo del dedo pasando por el punto medio de cada par. */
export function tracePath(points: Point[]): Path2D {
  const path = new Path2D();
  if (points.length < 3) return path;
  const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = middle(points[points.length - 1], points[0]);
  path.moveTo(start.x, start.y);
  points.forEach((point, index) => { const to = middle(point, points[(index + 1) % points.length]); path.quadraticCurveTo(point.x, point.y, to.x, to.y); });
  path.closePath();
  return path;
}

/** Lo recortado, sin aire alrededor. Los puntos vienen en píxeles de la foto. */
export function cutFree(photo: HTMLCanvasElement, points: Point[]): HTMLCanvasElement | null {
  const xs = points.map(({ x }) => x); const ys = points.map(({ y }) => y);
  const left = Math.max(0, Math.min(...xs)); const top = Math.max(0, Math.min(...ys));
  const width = Math.min(photo.width, Math.max(...xs)) - left; const height = Math.min(photo.height, Math.max(...ys)) - top;
  if (points.length < 8 || width < photo.width * .06 || height < photo.height * .06) return null;
  const scale = Math.min(1, SIDE / Math.max(width, height));
  const canvas = canvasOf(width * scale, height * scale);
  const context = canvas.getContext('2d')!;
  context.scale(scale, scale); context.translate(-left, -top);
  context.clip(tracePath(points)); context.imageSmoothingQuality = 'high'; context.drawImage(photo, 0, 0);
  return canvas;
}

export function cutShape(photo: HTMLCanvasElement, shape: Exclude<Shape, 'free'>, view: { x: number; y: number; zoom: number }): HTMLCanvasElement {
  const canvas = canvasOf(SIDE);
  const context = canvas.getContext('2d')!;
  context.clip(shapePath(shape, SIDE));
  const scale = SIDE / Math.min(photo.width, photo.height) * view.zoom;
  context.translate(SIDE / 2 + view.x * SIDE, SIDE / 2 + view.y * SIDE); context.scale(scale, scale); context.imageSmoothingQuality = 'high';
  context.drawImage(photo, -photo.width / 2, -photo.height / 2);
  return canvas;
}

export interface Look { border: boolean; text: string; color: string; /** Altura del texto, de 0 a 1. */ at: number }
export function drawSticker(canvas: HTMLCanvasElement, cut: HTMLCanvasElement | null, look: Look): void {
  canvas.width = SIDE; canvas.height = SIDE;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  if (cut) {
    const room = SIDE - EDGE * 2 - 6;
    const scale = Math.min(room / cut.width, room / cut.height);
    const width = cut.width * scale; const height = cut.height * scale;
    const left = (SIDE - width) / 2; const top = (SIDE - height) / 2;
    if (look.border) {
      // El borde es la misma silueta en blanco, repetida alrededor.
      const shade = canvasOf(SIDE); const ink = shade.getContext('2d')!;
      ink.drawImage(cut, left, top, width, height); ink.globalCompositeOperation = 'source-in'; ink.fillStyle = '#fff'; ink.fillRect(0, 0, SIDE, SIDE);
      for (let step = 0; step < 40; step += 1) { const angle = step / 40 * Math.PI * 2; context.drawImage(shade, Math.cos(angle) * EDGE, Math.sin(angle) * EDGE); }
    }
    context.drawImage(cut, left, top, width, height);
  }
  const text = look.text.trim();
  if (!text) return;
  const lines = wrap(text);
  context.textAlign = 'center'; context.textBaseline = 'middle'; context.lineJoin = 'round';
  let size = cut ? 84 : 150;
  const font = () => { context.font = `800 ${size}px -apple-system, "SF Pro Rounded", system-ui, sans-serif`; };
  for (font(); size > 24 && (Math.max(...lines.map((line) => context.measureText(line).width)) > SIDE - 52 || size * 1.08 * lines.length > SIDE - 40); size -= 4, font());
  font();
  const block = size * 1.08 * lines.length;
  const middle = Math.max(block / 2 + 12, Math.min(SIDE - block / 2 - 12, (cut ? look.at : .5) * SIDE));
  lines.forEach((line, index) => {
    const y = middle + (index - (lines.length - 1) / 2) * size * 1.08;
    context.lineWidth = Math.max(16, size * .26); context.strokeStyle = '#fff'; context.strokeText(line, SIDE / 2, y);
  });
  lines.forEach((line, index) => { context.fillStyle = look.color; context.fillText(line, SIDE / 2, middle + (index - (lines.length - 1) / 2) * size * 1.08); });
}
function wrap(text: string): string[] {
  const words = text.split(/\s+/); const lines: string[] = [];
  for (const word of words) { const last = lines[lines.length - 1]; if (last !== undefined && (last.length + word.length) < 11) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word); }
  return lines.slice(0, 4);
}
export const asPng = (canvas: HTMLCanvasElement): Promise<Blob> => new Promise((done, fail) => canvas.toBlob((blob) => blob ? done(blob) : fail(new Error('Este dispositivo no pudo crear el sticker.')), 'image/png'));
