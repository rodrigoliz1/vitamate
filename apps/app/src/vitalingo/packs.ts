/** Paquetes de la edición 2: se bajan una vez, se comprueban, sirven sin internet y se pueden borrar. Todavía nadie los usa. */
import { readLingoPack, type LingoPackEntry, type LingoPackFile } from '@vitamate/domain/lingo';

export interface StoredPack { id: string; level: string; version: number; bytes: number; at: string }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vitamate-lingo-packs', 1);
    // La lista va aparte: enseñarla no obliga a cargar el contenido.
    request.onupgradeneeded = () => { request.result.createObjectStore('list', { keyPath: 'id' }); request.result.createObjectStore('text'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB'));
  });
}
async function turn<T>(mode: IDBTransactionMode, work: (list: IDBObjectStore, text: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const data = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = data.transaction(['list', 'text'], mode), request = work(transaction.objectStore('list'), transaction.objectStore('text'));
      transaction.oncomplete = () => resolve(request?.result as T);
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('indexedDB'));
    });
  } finally { data.close(); }
}
const hex = (data: ArrayBuffer) => [...new Uint8Array(data)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export const lingoPacks = {
  list: () => turn<StoredPack[]>('readonly', (list) => list.getAll() as IDBRequest<StoredPack[]>),
  async read(id: string): Promise<LingoPackFile | null> {
    const text = await turn<string | undefined>('readonly', (_, texts) => texts.get(id) as IDBRequest<string | undefined>);
    return text === undefined ? null : readLingoPack(text);
  },
  /** Baja y guarda. Si algo no cuadra, se conserva la versión que ya había. */
  async install(entry: LingoPackEntry, get: typeof fetch = fetch): Promise<StoredPack> {
    const have = (await lingoPacks.list()).find(({ id }) => id === entry.id);
    if (have && have.version >= entry.version) return have;
    if (!entry.url.startsWith('https://')) throw new Error('No pudimos descargar este curso.');
    const reply = await get(entry.url);
    if (!reply.ok) throw new Error('No pudimos descargar este curso.');
    const data = await reply.arrayBuffer();
    if (data.byteLength !== entry.bytes || hex(await crypto.subtle.digest('SHA-256', data)) !== entry.sha256.toLowerCase()) throw new Error('La descarga llegó incompleta. Inténtalo de nuevo.');
    const text = new TextDecoder().decode(data), pack = readLingoPack(text);
    if (pack.version !== entry.version || pack.level !== entry.level) throw new Error('La descarga llegó incompleta. Inténtalo de nuevo.');
    const stored: StoredPack = { id: entry.id, level: entry.level, version: entry.version, bytes: entry.bytes, at: new Date().toISOString() };
    await turn('readwrite', (list, texts) => { list.put(stored); texts.put(text, entry.id); });
    return stored;
  },
  remove: (id: string) => turn<void>('readwrite', (list, texts) => { list.delete(id); texts.delete(id); }),
};
