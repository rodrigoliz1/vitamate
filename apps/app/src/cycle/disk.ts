import { Capacitor, registerPlugin } from '@capacitor/core';
import type { CycleDisk } from './store';

interface PrivateVaultPlugin {
  read(options: { name: string }): Promise<{ text: string | null }>;
  write(options: { name: string; text: string }): Promise<void>;
  remove(options: { name: string }): Promise<void>;
  shield(options: { on: boolean }): Promise<void>;
}
const PrivateVault = registerPlugin<PrivateVaultPlugin>('PrivateVault');
const native = Capacitor.getPlatform() === 'ios';

/** iPhone: archivo que iOS cifra mientras está bloqueado y que no entra a iCloud ni a las copias de la computadora. */
const phone = (name: string): CycleDisk => ({
  read: async () => (await PrivateVault.read({ name })).text ?? null,
  write: (text) => PrivateVault.write({ name, text }),
  clear: () => PrivateVault.remove({ name }),
});

// ---------- Navegador: cifrado con una llave que ni la propia página puede extraer ----------
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vitamate-cycle', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('keys'); request.result.createObjectStore('vaults'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB'));
  });
}
async function use<T>(store: 'keys' | 'vaults', mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const data = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const turn = data.transaction(store, mode);
      const request = action(turn.objectStore(store));
      turn.oncomplete = () => resolve(request.result);
      turn.onerror = () => reject(turn.error ?? new Error('indexedDB'));
      turn.onabort = turn.onerror;
    });
  } finally { data.close(); }
}
async function keyFor(name: string): Promise<CryptoKey> {
  const saved = await use('keys', 'readonly', (store) => store.get(name) as IDBRequest<CryptoKey | undefined>);
  if (saved) return saved;
  const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  // Si otra pestaña se adelantó, se usa la suya.
  await use('keys', 'readwrite', (store) => store.add(fresh, name)).catch(() => undefined);
  return use('keys', 'readonly', (store) => store.get(name) as IDBRequest<CryptoKey>);
}
const web = (name: string): CycleDisk => ({
  read: async () => {
    const saved = await use('vaults', 'readonly', (store) => store.get(name) as IDBRequest<{ iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer } | undefined>);
    return saved ? new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: saved.iv }, await keyFor(name), saved.data)) : null;
  },
  write: async (text) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(name), new TextEncoder().encode(text));
    await use('vaults', 'readwrite', (store) => store.put({ iv, data }, name));
  },
  clear: async () => { await use('vaults', 'readwrite', (store) => store.delete(name)); await use('keys', 'readwrite', (store) => store.delete(name)); },
});

export const cycleDisk = (user: string): CycleDisk => native ? phone(user) : web(user);
/** Tapa la pantalla en el selector de apps mientras se ve algo de VITACYCLE. */
export const shieldScreen = (on: boolean): void => { if (native) void PrivateVault.shield({ on }).catch(() => undefined); };
