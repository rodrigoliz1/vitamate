import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type ShelfAccess = 'full' | 'limited' | 'ask' | 'denied';
export type ShelfKind = 'all' | 'photos' | 'videos';
export interface ShelfItem { id: string; video: boolean; seconds: number }
export interface Album { /** Vacío: todo el carrete, en el orden en que se guardó. */ id: string; title: string; count: number; cover?: string }
interface PhotoShelfPlugin {
  access(options: { ask?: boolean }): Promise<{ state: ShelfAccess }>;
  albums(options: { kind: ShelfKind }): Promise<{ albums: Album[] }>;
  items(options: { album: string; kind: ShelfKind; offset: number; limit: number }): Promise<{ total: number; items: ShelfItem[] }>;
  thumbs(options: { ids: string[]; side: number }): Promise<{ thumbs: Record<string, string> }>;
  chooseMore(): Promise<void>; openSettings(): Promise<void>;
  takeShared(): Promise<{ items: Array<{ path: string; video: boolean }> }>;
  addListener(event: 'changed', listener: () => void): Promise<PluginListenerHandle>;
}
export const PhotoShelf = registerPlugin<PhotoShelfPlugin>('PhotoShelf');
/** La galería propia sólo existe en iPhone; en la web se usa el selector del navegador. */
export const hasShelf = (): boolean => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('PhotoShelf');

const KEEP = 900;
const BATCH = 24;
const known = new Map<string, string>();
const waiting = new Map<string, Array<(thumb: string | undefined) => void>>();
let running = 0;
let timer = 0;

function run(): void {
  timer = 0;
  while (running < 3 && waiting.size) {
    // Lo último que se pidió es lo que está en pantalla: va primero.
    const batch = [...waiting.entries()].slice(-BATCH);
    for (const [id] of batch) waiting.delete(id);
    running += 1;
    void PhotoShelf.thumbs({ ids: batch.map(([id]) => id), side: 260 }).then(({ thumbs }) => thumbs, () => ({} as Record<string, string>)).then((thumbs) => {
      for (const [id, done] of batch) {
        const thumb = thumbs[id];
        if (thumb) { known.set(id, thumb); if (known.size > KEEP) known.delete(known.keys().next().value!); }
        for (const give of done) give(thumb);
      }
      running -= 1;
      run();
    });
  }
}
export const knownThumb = (id: string): string | undefined => known.get(id);
/** Miniatura de una foto o video. Se piden juntas las que hacen falta; regresa cómo dejar de esperarla. */
export function wantThumb(id: string, give: (thumb: string | undefined) => void): () => void {
  const ready = known.get(id);
  if (ready) { give(ready); return () => undefined; }
  waiting.set(id, [...waiting.get(id) ?? [], give]);
  timer ||= window.setTimeout(run, 16);
  return () => {
    const left = waiting.get(id)?.filter((item) => item !== give);
    if (!left) return;
    if (left.length) waiting.set(id, left); else waiting.delete(id);
  };
}
