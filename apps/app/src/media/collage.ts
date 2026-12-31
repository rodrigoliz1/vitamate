import { clampView, coverScale, type Size, type View } from './geometry';

/** Lugar de una foto dentro del collage, en fracciones del total. */
export interface Cell { x: number; y: number; w: number; h: number }
export interface Layout { id: string; cells: Cell[] }
const cell = (x: number, y: number, w: number, h: number): Cell => ({ x, y, w, h });
const T = 1 / 3;
export const LAYOUTS: Layout[] = [
  { id: '2-filas', cells: [cell(0, 0, 1, .5), cell(0, .5, 1, .5)] },
  { id: '2-columnas', cells: [cell(0, 0, .5, 1), cell(.5, 0, .5, 1)] },
  { id: '3-filas', cells: [cell(0, 0, 1, T), cell(0, T, 1, T), cell(0, 2 * T, 1, T)] },
  { id: '3-arriba', cells: [cell(0, 0, 1, .56), cell(0, .56, .5, .44), cell(.5, .56, .5, .44)] },
  { id: '3-lado', cells: [cell(0, 0, .6, 1), cell(.6, 0, .4, .5), cell(.6, .5, .4, .5)] },
  { id: '4-cuadros', cells: [cell(0, 0, .5, .5), cell(.5, 0, .5, .5), cell(0, .5, .5, .5), cell(.5, .5, .5, .5)] },
  { id: '4-arriba', cells: [cell(0, 0, 1, .6), cell(0, .6, T, .4), cell(T, .6, T, .4), cell(2 * T, .6, T, .4)] },
  { id: '5-cuadros', cells: [cell(0, 0, .5, .5), cell(.5, 0, .5, .5), cell(0, .5, T, .5), cell(T, .5, T, .5), cell(2 * T, .5, T, .5)] },
  { id: '6-cuadros', cells: [cell(0, 0, .5, T), cell(.5, 0, .5, T), cell(0, T, .5, T), cell(.5, T, .5, T), cell(0, 2 * T, .5, T), cell(.5, 2 * T, .5, T)] },
];
export const FORMATS: Array<{ id: 'story' | 'post' | 'square'; label: string; ratio: number }> = [{ id: 'story', label: '9:16', ratio: 9 / 16 }, { id: 'post', label: '4:5', ratio: .8 }, { id: 'square', label: '1:1', ratio: 1 }];
/** Separación entre fotos, en anchos del collage. */
export const GAPS = [0, .012, .03];
export const TONES = ['#ffffff', '#101214', '#afd83a', '#f4ead9'];

export interface Box { left: number; top: number; width: number; height: number }
/** Caja de una foto ya con separación: igual entre fotos que en la orilla. */
export function cellBox({ x, y, w, h }: Cell, size: Size, gap: number): Box {
  const space = gap * size.width;
  const inner = { width: size.width - space, height: size.height - space };
  return { left: space + x * inner.width, top: space + y * inner.height, width: w * inner.width - space, height: h * inner.height - space };
}

export interface CollagePhoto { key: number; full: HTMLCanvasElement; small: HTMLCanvasElement; view: View }

/** Pasa las fotos a otra distribución sin perder ninguna mientras quepan. */
export const fitCells = <T>(cells: Array<T | null>, count: number): Array<T | null> => {
  const filled = cells.filter((item): item is T => item !== null);
  if (cells.length <= count) return [...cells, ...Array.from({ length: count - cells.length }, () => null)];
  return filled.length > count ? filled.slice(0, count) : [...filled, ...Array.from({ length: count - filled.length }, () => null)];
};

export function renderCollage(layout: Layout, photos: Array<CollagePhoto | null>, ratio: number, gap: number, tone: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ratio < .7 ? 1_080 : 1_350;
  canvas.height = Math.round(canvas.width / ratio);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Este dispositivo no pudo preparar el collage.');
  context.imageSmoothingQuality = 'high';
  context.fillStyle = tone;
  context.fillRect(0, 0, canvas.width, canvas.height);
  layout.cells.forEach((place, index) => {
    const photo = photos[index];
    if (!photo) return;
    const box = cellBox(place, canvas, gap);
    const view = clampView(photo.view, photo.full, box, 0);
    const scale = coverScale(photo.full, box, 0) * view.zoom;
    context.save();
    context.beginPath();
    context.roundRect(box.left, box.top, box.width, box.height, gap ? canvas.width * .014 : 0);
    context.clip();
    context.translate(box.left + box.width / 2 + view.x * box.width, box.top + box.height / 2 + view.y * box.width);
    context.scale(scale, scale);
    context.drawImage(photo.full, -photo.full.width / 2, -photo.full.height / 2);
    context.restore();
  });
  return canvas;
}
