import { useSyncExternalStore } from 'react';
import type { ChatMessage } from '@vitamate/domain';
import type { Recording } from '../media/voice';
import type { ChatFilm } from '../media/ChatCamera';
import { sendSealed, type Draft } from '../seal/chats';
import { uploadSealed } from '../seal/files';
import { plainFetch, prepareVideo } from '../services/video';

export interface Outgoing { message: ChatMessage; draft: Draft; /** Fotos por subir. */ previews: string[]; voice?: Recording; film?: ChatFilm; /** Sticker propio por subir. */ sticker?: Blob; state: 'sending' | 'failed' | 'sent' }

/** Los mensajes por enviar viven fuera de la pantalla: salir del chat no los pierde. */
const STORE_KEY = 'vitamate.outbox.v1';
const NONE: Outgoing[] = [];
let boxes = new Map<string, Outgoing[]>();
const lines = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();
const keyOf = (me: string, other: string) => `${me}:${other}`;

function stored(): Record<string, Outgoing[]> {
  try { return JSON.parse(window.localStorage.getItem(STORE_KEY) ?? '{}') as Record<string, Outgoing[]>; } catch { return {}; }
}
function read(key: string): Outgoing[] {
  const known = boxes.get(key);
  if (known) return known;
  // Lo que quedó de otra sesión espera a que la persona decida reintentar.
  const items = (stored()[key] ?? NONE).map((item) => ({ ...item, previews: [], state: 'failed' as const }));
  boxes.set(key, items.length ? items : NONE);
  return boxes.get(key)!;
}
function write(key: string, change: (items: Outgoing[]) => Outgoing[]): void {
  const next = change(read(key));
  boxes.set(key, next.length ? next : NONE);
  // Las fotos y notas de voz pesan demasiado para guardarlas aquí: ésas duran mientras la app esté abierta.
  const saved = stored();
  const texts = next.filter(({ state, previews, voice, film, sticker }) => state !== 'sent' && !previews?.length && !voice && !film && !sticker);
  if (texts.length) saved[key] = texts; else delete saved[key];
  try { window.localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch { /* Sin espacio, siguen en memoria. */ }
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const useOutbox = (me: string, other: string): Outgoing[] => useSyncExternalStore(subscribe, () => read(keyOf(me, other)));

/** Manda en el orden en que se escribió. Devuelve el error, si hubo. */
export function sendOutgoing(me: string, other: string, item: Outgoing): Promise<unknown> {
  const key = keyOf(me, other);
  const id = item.message.id;
  const session = boxes;
  const patch = (changes: Partial<Outgoing>) => { if (session === boxes) write(key, (items) => items.map((entry) => entry.message.id === id ? { ...entry, ...changes } : entry)); };
  write(key, (items) => [...items.filter(({ message }) => message.id !== id), { ...item, state: 'sending' }]);
  const work = async (): Promise<unknown> => {
    // Si cambió la cuenta mientras esperaba su turno, no sale con otro nombre.
    if (session !== boxes) return null;
    try {
      let { draft } = item;
      if (item.sticker && !draft.sticker) { draft = { ...draft, sticker: { file: await uploadSealed(new Blob([item.sticker], { type: 'image/png' })) } }; patch({ draft }); if (session !== boxes) return null; }
      if ((item.previews.length && !draft.photos && !draft.film) || (item.voice && !draft.voice)) {
        const photo = async (preview: string) => uploadSealed(new Blob([await (await plainFetch(preview)).arrayBuffer()], { type: 'image/jpeg' }));
        if (item.voice) { const { blob, kind, seconds, peaks } = item.voice; draft = { ...draft, voice: { file: await uploadSealed(new Blob([blob], { type: kind === 'wav' ? 'audio/wav' : 'audio/mp4' })), seconds, peaks } }; }
        else if (item.film) {
          const { clip, start, length, muted } = item.film;
          const video = await prepareVideo(clip, start, length, muted);
          // Lo de una sola vez va sin portada: sería otra forma de verlo.
          const [file, cover] = await Promise.all([uploadSealed(video.body), draft.once ? null : photo(item.previews[0])]);
          draft = { ...draft, ...(cover ? { photos: [cover] } : {}), film: { file, start: video.start, seconds: length, ratio: clip.width / clip.height, flip: Boolean(clip.flip), muted } };
        } else draft = { ...draft, photos: await Promise.all(item.previews.map(photo)) };
        // Si falla el envío, no se vuelve a subir el archivo.
        patch({ draft });
        if (session !== boxes) return null;
      }
      const message = await sendSealed(other, draft);
      patch({ message, state: 'sent' });
      return null;
    } catch (reason) {
      patch({ state: 'failed' });
      return session === boxes ? reason : null;
    }
  };
  const turn = (lines.get(key) ?? Promise.resolve()).then(work);
  lines.set(key, turn);
  return turn;
}

export const dropOutgoing = (me: string, other: string, ids: string[]): void => {
  const key = keyOf(me, other);
  if (read(key).some(({ message }) => ids.includes(message.id))) write(key, (items) => items.filter(({ message }) => !ids.includes(message.id)));
};

/** Al cambiar de cuenta se suelta la memoria; al cerrar sesión, también lo guardado. */
export function forgetOutbox(erase = false): void {
  boxes = new Map();
  lines.clear();
  if (erase) window.localStorage.removeItem(STORE_KEY);
}
