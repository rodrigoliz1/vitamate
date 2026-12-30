import { Capacitor } from '@capacitor/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';

/** Dónde vive la llave privada: el llavero de iOS en el iPhone; en la web, el almacén del navegador. */
const native = Capacitor.isNativePlatform();
const name = (user: string) => `vitamate.seal.${user}`;

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('vitamate-seal', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('indexedDB'));
  });
}
async function web<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const data = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const turn = data.transaction('keys', mode);
      const request = action(turn.objectStore('keys'));
      turn.oncomplete = () => resolve(request.result);
      turn.onerror = () => reject(turn.error ?? new Error('indexedDB'));
      turn.onabort = turn.onerror;
    });
  } finally { data.close(); }
}

export async function readVault(user: string): Promise<string | null> {
  const value: unknown = native ? await SecureStorage.getItem(name(user)) : await web('readonly', (store) => store.get(user) as IDBRequest<unknown>);
  return typeof value === 'string' ? value : null;
}
export async function writeVault(user: string, value: string): Promise<void> {
  if (native) await SecureStorage.setItem(name(user), value); else await web('readwrite', (store) => store.put(value, user));
}
export async function clearVault(user: string): Promise<void> {
  if (native) await SecureStorage.removeItem(name(user)); else await web('readwrite', (store) => store.delete(user));
}
