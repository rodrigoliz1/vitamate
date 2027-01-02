/** Dónde vive el historial de estudio en el teléfono: IndexedDB, que no tiene el tope de 5 MB de localStorage. */
import { lingoOrder, type LingoEvent, type LingoPlace, type LingoPoint, type LingoProfile } from '@vitamate/domain/lingo';

export interface LingoMeta { /** Ya se trasladó lo que había en localStorage. */ moved?: boolean; cursor: number; profile?: LingoProfile; profilePending?: boolean; points: LingoPoint[] }
export interface LingoDisk {
  meta(user: string): Promise<LingoMeta>;
  change(user: string, changes: Partial<LingoMeta>): Promise<void>;
  /** Guarda lo que falte sin tocar lo que ya estaba. Con `changes`, todo queda o nada queda. */
  add(user: string, events: LingoEvent[], waiting: boolean, changes?: Partial<LingoMeta>): Promise<void>;
  read(user: string, after: LingoPlace | null, limit: number): Promise<LingoEvent[]>;
  total(user: string): Promise<number>;
  /** Lo que falta mandar a la cuenta, lo más antiguo primero. */
  waiting(user: string, limit: number): Promise<LingoEvent[]>;
  sent(user: string, ids: string[]): Promise<void>;
  clear(user: string): Promise<void>;
}
const blank = (): LingoMeta => ({ cursor: 0, points: [] });

interface Row { user: string; id: string; at: string; event: LingoEvent; /** Sólo existe mientras falta mandarlo: así el índice sólo trae lo pendiente. */ waiting?: 1 }
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vitamate-lingo', 1);
    request.onupgradeneeded = () => {
      const events = request.result.createObjectStore('events', { keyPath: ['user', 'id'] });
      events.createIndex('order', ['user', 'at', 'id']);
      events.createIndex('waiting', ['user', 'waiting', 'at']);
      request.result.createObjectStore('meta');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB'));
    request.onblocked = () => reject(new Error('indexedDB'));
  });
}
/** Abre, trabaja y cierra: iOS corta las conexiones que se quedan abiertas cuando la app pasa a segundo plano. */
async function turn<T>(mode: IDBTransactionMode, work: (events: IDBObjectStore, meta: IDBObjectStore) => { value: T } | IDBRequest<T>): Promise<T> {
  const data = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = data.transaction(['events', 'meta'], mode);
      const result = work(transaction.objectStore('events'), transaction.objectStore('meta'));
      transaction.oncomplete = () => resolve('value' in result ? result.value : result.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('indexedDB'));
    });
  } finally { data.close(); }
}
const merge = (meta: IDBObjectStore, user: string, changes: Partial<LingoMeta>) => {
  const before = meta.get(user) as IDBRequest<LingoMeta | undefined>;
  before.onsuccess = () => { meta.put({ ...blank(), ...before.result, ...changes }, user); };
};
/** Todas las claves de una persona: un arreglo siempre va después de cualquier texto. */
const all = (user: string) => IDBKeyRange.bound([user], [user, []]);

export const phoneDisk: LingoDisk = {
  meta: async (user) => ({ ...blank(), ...await turn('readonly', (_, meta) => meta.get(user) as IDBRequest<LingoMeta | undefined>) }),
  change: (user, changes) => turn('readwrite', (_, meta) => { merge(meta, user, changes); return { value: undefined }; }),
  add: (user, events, waiting, changes) => turn('readwrite', (store, meta) => {
    for (const event of events) {
      const known = store.getKey([user, event.id]);
      known.onsuccess = () => { if (known.result === undefined) store.put({ user, id: event.id, at: event.at, event, ...(waiting ? { waiting: 1 } : {}) } satisfies Row); };
    }
    if (changes) merge(meta, user, changes);
    return { value: undefined };
  }),
  read: async (user, after, limit) => (await turn('readonly', (store) => store.index('order').getAll(after ? IDBKeyRange.bound([user, after.at, after.id], [user, []], true) : all(user), limit) as IDBRequest<Row[]>)).map((row) => row.event),
  total: (user) => turn('readonly', (store) => store.index('order').count(all(user))),
  waiting: async (user, limit) => (await turn('readonly', (store) => store.index('waiting').getAll(all(user), limit) as IDBRequest<Row[]>)).map((row) => row.event),
  sent: (user, ids) => turn('readwrite', (store) => {
    for (const id of ids) { const found = store.get([user, id]) as IDBRequest<Row | undefined>; found.onsuccess = () => { if (!found.result) return; const { waiting: _, ...row } = found.result; store.put(row); }; }
    return { value: undefined };
  }),
  clear: (user) => turn('readwrite', (store, meta) => { store.delete(IDBKeyRange.bound([user], [user, []])); meta.delete(user); return { value: undefined }; }),
};

/** Si el navegador no deja guardar, se estudia igual y la cuenta conserva la copia. */
export function memoryDisk(): LingoDisk {
  const rows = new Map<string, Row>(), metas = new Map<string, LingoMeta>();
  const of = (user: string) => [...rows.values()].filter((row) => row.user === user).sort(lingoOrder);
  const change = (user: string, changes: Partial<LingoMeta>) => { metas.set(user, { ...blank(), ...metas.get(user), ...changes }); };
  return {
    meta: async (user) => metas.get(user) ?? blank(),
    change: async (user, changes) => change(user, changes),
    add: async (user, events, waiting, changes) => { for (const event of events) if (!rows.has(`${user} ${event.id}`)) rows.set(`${user} ${event.id}`, { user, id: event.id, at: event.at, event, ...(waiting ? { waiting: 1 } : {}) }); if (changes) change(user, changes); },
    read: async (user, after, limit) => of(user).filter((row) => !after || lingoOrder(row, after) > 0).slice(0, limit).map((row) => row.event),
    total: async (user) => of(user).length,
    waiting: async (user, limit) => of(user).filter((row) => row.waiting).slice(0, limit).map((row) => row.event),
    sent: async (user, ids) => { for (const id of ids) delete rows.get(`${user} ${id}`)?.waiting; },
    clear: async (user) => { for (const row of of(user)) rows.delete(`${user} ${row.id}`); metas.delete(user); },
  };
}
