import { Capacitor } from '@capacitor/core';
import { VideoTools } from '../services/video';
import type { Picked } from './pick';
import type { ShelfItem } from './shelf';

export interface GalleryRequest { videos: boolean | 'only'; limit: number; done(items: Picked[]): void }
let show: ((request: GalleryRequest) => void) | null = null;
/** La pantalla de la galería se monta una sola vez, sobre todo lo demás. */
export const mountGallery = (open: ((request: GalleryRequest) => void) | null): void => { show = open; };
export const galleryReady = (): boolean => show !== null;
export const openGallery = (options: Omit<GalleryRequest, 'done'>): Promise<Picked[]> => new Promise((resolve) => { if (show) show({ ...options, done: resolve }); else resolve([]); });

/** Copia temporal de algo del carrete, lista para usarse. Lo que está en iCloud se descarga aquí. */
export async function takeItem(item: ShelfItem): Promise<Picked> {
  const { path } = await VideoTools.openRecent({ id: item.id });
  return { kind: item.video ? 'video' : 'photo', url: Capacitor.convertFileSrc(path), path };
}
