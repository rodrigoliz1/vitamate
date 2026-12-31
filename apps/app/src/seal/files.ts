import { useEffect, useState } from 'react';
import { networkApi } from '../services/network';
import { plainFetch } from '../services/video';
import { stableUrl } from '../social/data';
import { openFile, sealFile } from './crypto';

export interface SealedFile { path: string; k: string; i: string; t: string }
const PREFIX = 'sealed:';
const KEEP = 90;
// La otra persona elige el tipo: sólo se abre como foto, video o audio.
const TYPES = ['image/jpeg', 'image/png', 'video/mp4', 'audio/mp4', 'audio/wav'];
const known = new Map<string, SealedFile & { url: string }>();
const opened = new Map<string, Promise<string>>();
/** Lo ya abierto, para pintarlo sin parpadeo. */
const shown = new Map<string, string>();

export const isSealed = (ref: string): boolean => ref.startsWith(PREFIX);
const pathOf = (url: string) => /[0-9a-f-]{36}\/[0-9a-f-]{36}\.bin/.exec(url)?.[0] ?? '';

/** Recuerda cómo se abre un archivo y devuelve una referencia que no cambia aunque el enlace se renueve. */
export function fileRef(url: string | null | undefined, file: Omit<SealedFile, 'path'>): string {
  const path = pathOf(url ?? '');
  if (!url || !path) return '';
  known.set(path, { ...file, path, url });
  return PREFIX + path;
}

const blobUrl = (data: ArrayBuffer, type: string) => URL.createObjectURL(new Blob([data], { type: TYPES.includes(type) ? type : 'application/octet-stream' }));

function remember(path: string, link: Promise<string>): Promise<string> {
  opened.delete(path);
  opened.set(path, link);
  link.then((url) => shown.set(path, url), () => undefined);
  link.catch(() => { if (opened.get(path) === link) opened.delete(path); });
  // Lo menos usado se suelta para no llenar la memoria del teléfono.
  for (const [old, value] of opened) { if (opened.size <= KEEP) break; opened.delete(old); shown.delete(old); void value.then((url) => window.setTimeout(() => URL.revokeObjectURL(url), 60_000), () => undefined); }
  return link;
}

/** Baja el archivo cerrado y lo abre en el dispositivo. */
export function openRef(ref: string): Promise<string> {
  if (!isSealed(ref)) return Promise.resolve(ref.startsWith('http') ? stableUrl(ref) : ref);
  const path = ref.slice(PREFIX.length);
  const ready = opened.get(path);
  if (ready) return remember(path, ready);
  const file = known.get(path);
  if (!file) return Promise.reject(new Error('Ese archivo ya no está disponible.'));
  return remember(path, (async () => {
    const answer = await plainFetch(file.url);
    if (!answer.ok) throw new Error('Ese archivo ya no está disponible.');
    return blobUrl(await openFile(await answer.arrayBuffer(), file.k, file.i), file.t);
  })());
}

export async function uploadSealed(file: Blob): Promise<SealedFile> {
  const type = file.type.split(';')[0];
  const data = await file.arrayBuffer();
  const [{ path, url }, sealed] = await Promise.all([networkApi.sealedTicket(), sealFile(data)]);
  const answer = await plainFetch(url, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: new Blob([sealed.data], { type: 'application/octet-stream' }) }).catch(() => null);
  if (!answer?.ok) throw new Error('No pudimos subir el archivo. Revisa tu conexión e inténtalo de nuevo.');
  // Quien lo mandó no tiene que volver a bajarlo.
  void remember(path, Promise.resolve(blobUrl(data, type)));
  return { path, k: sealed.key, i: sealed.iv, t: type };
}

export function forgetFiles(): void {
  for (const link of opened.values()) void link.then((url) => URL.revokeObjectURL(url), () => undefined);
  opened.clear();
  shown.clear();
  known.clear();
}

/** Dirección lista para mostrar; vacía mientras se abre, y nula si no se pudo. */
export function useFile(ref: string | null | undefined): string | null {
  const [link, setLink] = useState<{ ref: string; url: string | null } | null>(null);
  const sealed = Boolean(ref && isSealed(ref));
  useEffect(() => {
    if (!ref || !sealed) return undefined;
    let live = true;
    openRef(ref).then((url) => { if (live) setLink({ ref, url }); }, () => { if (live) setLink({ ref, url: null }); });
    return () => { live = false; };
  }, [ref, sealed]);
  if (!ref) return '';
  return sealed ? link?.ref === ref ? link.url : shown.get(ref.slice(PREFIX.length)) ?? '' : stableUrl(ref);
}
