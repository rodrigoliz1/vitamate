import type { PhotoTag, SocialPerson, Placement, PostMusic, ShopCard, SocialAudience, SocialCard } from '@vitamate/domain';
import { plainFetch, type VideoClip } from '../services/video';
import type { View } from './geometry';
import type { FilterId, Look } from './look';
import type { Layer, LayerKind, StoryStamp, Stroke } from './story';

/** Los borradores viven sólo en este dispositivo, separados por cuenta, y se borran solos a los siete días. */
export const DRAFT_DAYS = 7;
const DAY = 86_400_000;
const MAX_VIDEO = 150_000_000;
const LIMIT = 30;

/** Una publicación puesta en la historia se guarda por su identificador: al abrir se vuelve a pedir. */
export type SavedLayer = Exclude<Layer, { kind: 'post' | 'story' }> | (Placement & { id: number; kind: 'story'; storyId: string; look: number; open: 'full' | 'author' }) | (Placement & { id: number; kind: 'post'; postId: string; look: number });
export type SavedMedia = { kind: 'text' } | { kind: 'photo'; photo: Blob } | { kind: 'video'; file: Blob; clip: Omit<VideoClip, 'url' | 'path' | 'file'> };
export interface StoryDraft { media: SavedMedia; frame: Placement; colors: [string, string]; filter: FilterId; layers: SavedLayer[]; /** Menciones ocultas. */ people?: SocialPerson[]; strokes: Stroke[]; music: PostMusic | null; muted: boolean; clip: { start: number; length: number } }
export interface SavedShot { photo: Blob; view: View; quarter: number; angle: number; flip: boolean; look: Look }
export interface PostDraft { body: string; shots: SavedShot[]; ratio: number | null; card: SocialCard | null; music: PostMusic | null; products: ShopCard[]; paid: boolean; audience: SocialAudience; people?: PhotoTag[]; video: { file: Blob; preview: string; seconds: number; ratio: number } | null }
export type Draft = { id: string; owner: string; at: number; thumb: string; text: string } & ({ kind: 'story'; data: StoryDraft } | { kind: 'post' | 'reel'; data: PostDraft });

let base: Promise<IDBDatabase> | null = null;
const open = () => base ??= new Promise<IDBDatabase>((done, fail) => {
  const request = indexedDB.open('vitamate-drafts', 1);
  request.onupgradeneeded = () => { request.result.createObjectStore('drafts', { keyPath: 'id' }).createIndex('owner', 'owner'); };
  request.onsuccess = () => done(request.result);
  request.onerror = () => { base = null; fail(new Error('No pudimos abrir tus borradores en este dispositivo.')); };
});
async function work<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open();
  return new Promise((done, fail) => {
    const change = database.transaction('drafts', mode);
    const request = run(change.objectStore('drafts'));
    // Se da por hecho hasta que el dispositivo terminó de escribirlo.
    change.oncomplete = () => done(request.result);
    change.onerror = change.onabort = () => fail(new Error('No hay espacio en este dispositivo para guardar el borrador.'));
  });
}

export const draftDays = (at: number, now = Date.now()): number => Math.max(1, Math.ceil((at + DRAFT_DAYS * DAY - now) / DAY));
export const isAlive = (at: number, now = Date.now()): boolean => now - at < DRAFT_DAYS * DAY;

export async function listDrafts(owner: string): Promise<Draft[]> {
  const all = await work<Draft[]>('readonly', (store) => store.index('owner').getAll(owner));
  await Promise.all(all.filter(({ at }) => !isAlive(at)).map(({ id }) => dropDraft(id)));
  return all.filter(({ at }) => isAlive(at)).sort((a, b) => b.at - a.at);
}
export const dropDraft = (id: string): Promise<unknown> => work('readwrite', (store) => store.delete(id));

type NewDraft = Omit<Extract<Draft, { kind: 'story' }>, 'at'> | Omit<Extract<Draft, { kind: 'post' | 'reel' }>, 'at'>;
export async function keepDraft(draft: NewDraft): Promise<void> {
  const mine = await listDrafts(draft.owner);
  if (mine.length >= LIMIT && !mine.some(({ id }) => id === draft.id)) throw new Error('Ya tienes 30 borradores. Quita alguno para guardar otro.');
  await work('readwrite', (store) => store.put({ ...draft, at: Date.now() }));
}

export const photoBlob = (canvas: HTMLCanvasElement): Promise<Blob> => new Promise((done, fail) => canvas.toBlob((blob) => blob ? done(blob) : fail(new Error('No pudimos guardar el borrador.')), 'image/jpeg', .92));
export async function videoBlob(clip: Pick<VideoClip, 'url' | 'file'>): Promise<Blob> {
  const file = clip.file ?? await (await plainFetch(clip.url)).blob();
  if (file.size > MAX_VIDEO) throw new Error('Este video pesa demasiado para guardarlo como borrador. Recórtalo o publícalo ahora.');
  // Una copia propia: el archivo del carrete puede desaparecer.
  return new Blob([await file.arrayBuffer()], { type: 'video/mp4' });
}
export const thumbOf = (source: HTMLCanvasElement): string => {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 260 / source.width);
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .72);
};
export const saveLayer = (layer: Layer): SavedLayer => {
  if (layer.kind === 'story') { const { story, ...rest } = layer; return { ...rest, storyId: story.id }; }
  if (layer.kind !== 'post') return layer;
  const { post, ...rest } = layer;
  return { ...rest, postId: post.id };
};
/** Sólo lo compartido necesita volver a cargarse; si ya no existe, esa pieza se omite. */
export async function openLayers(saved: SavedLayer[], stamp: (id: string) => Promise<Extract<LayerKind, { kind: 'post' }>['post']>, shared: (id: string) => Promise<StoryStamp>): Promise<Layer[]> {
  const layers = await Promise.all(saved.map(async (layer): Promise<Layer | null> => {
    if (layer.kind === 'story') { const { storyId, ...rest } = layer; try { return { ...rest, story: await shared(storyId) }; } catch { return null; } }
    if (layer.kind !== 'post') return layer;
    const { postId, ...rest } = layer;
    try { return { ...rest, post: await stamp(postId) }; } catch { return null; }
  }));
  return layers.filter((layer): layer is Layer => Boolean(layer));
}
