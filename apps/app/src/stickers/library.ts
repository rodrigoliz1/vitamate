/** Los stickers creados o guardados viven sólo en este dispositivo, separados por cuenta. */
export interface OwnSticker { id: string; owner: string; image: Blob; at: number }
const LIMIT = 200;
let base: Promise<IDBDatabase> | null = null;
const open = () => base ??= new Promise<IDBDatabase>((done, fail) => {
  const request = indexedDB.open('vitamate-stickers', 1);
  request.onupgradeneeded = () => { request.result.createObjectStore('stickers', { keyPath: 'id' }).createIndex('owner', 'owner'); };
  request.onsuccess = () => done(request.result);
  request.onerror = () => { base = null; fail(new Error('No pudimos abrir tus stickers en este dispositivo.')); };
});
async function work<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open();
  return new Promise((done, fail) => { const request = run(database.transaction('stickers', mode).objectStore('stickers')); request.onsuccess = () => done(request.result); request.onerror = () => fail(new Error('No pudimos guardar el sticker en este dispositivo.')); });
}
export const myStickers = async (owner: string): Promise<OwnSticker[]> => (await work<OwnSticker[]>('readonly', (store) => store.index('owner').getAll(owner))).sort((a, b) => b.at - a.at);
export async function keepSticker(owner: string, image: Blob): Promise<OwnSticker> {
  const mine = await myStickers(owner);
  // El mismo dibujo no se guarda dos veces.
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await image.arrayBuffer()));
  const id = `${owner}:${[...bytes.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  if (mine.length >= LIMIT && !mine.some((item) => item.id === id)) throw new Error('Ya tienes 200 stickers guardados. Quita alguno para agregar otro.');
  const item = { id, owner, image, at: Date.now() };
  await work('readwrite', (store) => store.put(item));
  return item;
}
export const dropSticker = (id: string): Promise<unknown> => work('readwrite', (store) => store.delete(id));

/** Los últimos de VITAMATE que usó, primero. */
const RECENT = 'vitamate.stickers.recent';
export const recentStickers = (): string[] => { try { const list = JSON.parse(localStorage.getItem(RECENT) ?? '[]') as unknown; return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string').slice(0, 8) : []; } catch { return []; } };
export const noteSticker = (id: string): void => { try { localStorage.setItem(RECENT, JSON.stringify([id, ...recentStickers().filter((other) => other !== id)].slice(0, 8))); } catch { /* Sin espacio no se recuerda. */ } };
