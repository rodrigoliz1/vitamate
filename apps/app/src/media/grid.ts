import type { ShelfItem } from './shelf';

/** Un video va solo; varias fotos, en el orden en que se tocan. */
export function toggleItem(chosen: ShelfItem[], item: ShelfItem, limit: number): ShelfItem[] {
  if (chosen.some(({ id }) => id === item.id)) return chosen.filter(({ id }) => id !== item.id);
  if (item.video || limit === 1) return [item];
  const photos = chosen.filter(({ video }) => !video);
  return photos.length < limit ? [...photos, item] : chosen;
}

/** Filas que hay que pintar para lo que se ve, con un margen arriba y abajo. */
export function windowOf(scroll: number, view: number, row: number, total: number, margin = 6): { from: number; to: number } {
  if (row <= 0) return { from: 0, to: 0 };
  const from = Math.max(0, Math.min(total, Math.floor(scroll / row) - margin));
  return { from, to: Math.max(from, Math.min(total, Math.ceil((scroll + view) / row) + margin)) };
}
