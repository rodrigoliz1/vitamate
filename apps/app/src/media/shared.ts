import { Capacitor } from '@capacitor/core';
import { hasShelf, PhotoShelf } from './shelf';
import type { Picked } from './pick';

/** Lo que llegó de Fotos con Compartir, si hay algo esperando. */
export async function takeShared(): Promise<Picked[]> {
  if (!hasShelf()) return [];
  const { items } = await PhotoShelf.takeShared().catch(() => ({ items: [] }));
  return items.map(({ path, video }) => ({ kind: video ? 'video' : 'photo', url: Capacitor.convertFileSrc(path), path }));
}

let held: Picked[] = [];
/** Pasa lo elegido a la siguiente pantalla: ésta lo toma una sola vez. */
export const handOff = (items: Picked[]): void => { held = items; };
export const takeHandOff = (): Picked[] => { const items = held; held = []; return items; };
