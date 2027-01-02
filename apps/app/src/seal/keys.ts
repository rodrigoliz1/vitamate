import { useSyncExternalStore } from 'react';
import type { ChatKey, MyKey } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { isCode, keyName, newIdentity, openBackup, sealBackup, type Identity } from './crypto';
import { allowReply } from '../services/inbox';
import { clearVault, readVault, writeVault } from './store';

/** Qué pasa con la llave de esta cuenta en este dispositivo.
 * `locked`: la cuenta ya tiene llave, pero aquí falta; se abre con el código. */
export interface SealState { user: string | null; status: 'loading' | 'ready' | 'locked' | 'failed'; /** Ya guardó su código. */ saved: boolean; /** Sube cuando algo de las llaves cambia. */ turn: number }
interface Vault { current: string | null; keys: Identity[]; saved: boolean }

let state: SealState = { user: null, status: 'loading', saved: true, turn: 0 };
let vault: Vault = { current: null, keys: [], saved: false };
let remote: MyKey | null = null;
let opening: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (changes: Partial<SealState>) => { state = { ...state, ...changes, turn: state.turn + 1 }; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useSeal = (): SealState => useSyncExternalStore(subscribe, () => state);
export const sealUser = (): string => state.user ?? '';

export function setSealUser(user: string | null): void {
  if (user === state.user) return;
  vault = { current: null, keys: [], saved: false };
  remote = null;
  opening = null;
  // Se llama al pintar: la pantalla se entera después, no a la mitad.
  state = { user, status: 'loading', saved: true, turn: state.turn + 1 };
  queueMicrotask(() => listeners.forEach((listener) => listener()));
}

const save = (user: string) => writeVault(user, JSON.stringify(vault));
async function load(user: string): Promise<Vault> {
  const value = await readVault(user);
  if (!value) return { current: null, keys: [], saved: false };
  const known = JSON.parse(value) as Vault;
  return { current: known.current ?? null, keys: Array.isArray(known.keys) ? known.keys : [], saved: Boolean(known.saved) };
}

async function open(user: string): Promise<void> {
  const mine = () => state.user === user;
  // Si el llavero no se puede leer, no se crea otra llave: se avisa y se reintenta.
  const local = await load(user);
  if (!mine()) return;
  vault = local;
  let next = (await networkApi.myKey()).key;
  if (!mine()) return;
  if (!next) {
    const identity = local.keys.find(({ id }) => id === local.current) ?? await newIdentity();
    // Primero queda a salvo en el dispositivo y luego se anuncia.
    vault = { current: identity.id, keys: [identity, ...local.keys.filter(({ id }) => id !== identity.id)], saved: local.saved };
    await save(user);
    try { next = (await networkApi.setKey(identity.id, identity.public, await sealBackup(user, identity), false)).key; }
    catch (reason) { if ((reason as { code?: string }).code !== 'KEY_EXISTS') throw reason; next = (await networkApi.myKey()).key; }
    if (!mine()) return;
  }
  remote = next;
  const ready = Boolean(next && vault.keys.some(({ id }) => id === next.id));
  if (ready && next && vault.current !== next.id) { vault = { ...vault, current: next.id }; await save(user); }
  set({ status: ready ? 'ready' : 'locked', saved: vault.saved });
  shareReply();
}

/** El iPhone contesta desde la notificación con la llave vigente. */
const shareReply = () => { const me = myIdentity(); if (me && state.user) void allowReply(state.user, me); };

/** Deja lista la llave una sola vez por cuenta; quien la necesita espera aquí. */
export function readySeal(again = false): Promise<void> {
  const { user } = state;
  if (!user) return Promise.reject(new Error('Inicia sesión para continuar.'));
  if (opening && !again) return opening;
  const turn: Promise<void> = open(user).catch((reason: unknown) => {
    if (opening === turn) opening = null;
    if (state.user !== user) return;
    // Sin internet, lo que ya se bajó se sigue pudiendo leer.
    set({ status: vault.current ? 'ready' : 'failed', saved: vault.saved });
    if (!vault.current) throw reason;
  });
  opening = turn;
  return turn;
}

export const myKeys = (): Identity[] => vault.keys;
export const myIdentity = (): Identity | null => state.status === 'ready' ? vault.keys.find(({ id }) => id === vault.current) ?? null : null;

export async function enterCode(code: string): Promise<boolean> {
  const { user } = state;
  if (!user || !isCode(code)) return false;
  remote = (await networkApi.myKey()).key;
  if (!remote?.backup) return false;
  const identity = await openBackup(user, remote, remote.backup, code);
  if (!identity || state.user !== user) return false;
  vault = { current: identity.id, keys: [identity, ...vault.keys.filter(({ id }) => id !== identity.id)], saved: true };
  await save(user);
  set({ status: 'ready', saved: true });
  shareReply();
  return true;
}

/** Llave nueva. Lo anterior deja de poder leerse en los dispositivos que no la tengan. */
export async function startOver(): Promise<void> {
  const { user } = state;
  if (!user) return;
  const identity = await newIdentity();
  const before = vault;
  vault = { ...vault, keys: [identity, ...vault.keys] };
  await save(user);
  try { remote = (await networkApi.setKey(identity.id, identity.public, await sealBackup(user, identity), true)).key; } catch (reason) { vault = before; await save(user); throw reason; }
  vault = { ...vault, current: identity.id, saved: false };
  await save(user);
  set({ status: 'ready', saved: false });
  shareReply();
}

export async function markSaved(): Promise<void> {
  if (!state.user) return;
  vault = { ...vault, saved: true };
  await save(state.user);
  set({ saved: true });
}
export const forgetVault = async (user: string): Promise<void> => { await clearVault(user).catch(() => undefined); window.localStorage.removeItem(peersKey(user)); };

// ---------- Llaves de las demás personas ----------

/** Lo que este dispositivo recuerda de cada persona, para notar si su llave cambia. */
interface Peer { ids: string[]; since: string; changed?: string; checked?: string }
const peersKey = (user: string) => `vitamate.peers.${user}`;
const readPeers = (): Record<string, Peer> => { try { return JSON.parse(window.localStorage.getItem(peersKey(sealUser())) ?? '{}') as Record<string, Peer>; } catch { return {}; } };
const writePeer = (person: string, peer: Peer) => { try { window.localStorage.setItem(peersKey(sealUser()), JSON.stringify({ ...readPeers(), [person]: peer })); } catch { /* Sin espacio, se vuelve a notar después. */ } };

export function notePeer(person: string, id: string, at = new Date().toISOString()): void {
  if (person === sealUser()) return;
  const known = readPeers()[person];
  if (!known) { writePeer(person, { ids: [id], since: at }); return; }
  if (known.ids.includes(id)) return;
  const later = Date.parse(at) >= Date.parse(known.since);
  writePeer(person, { ...known, ids: [...known.ids, id].slice(-20), ...(later ? { changed: at, checked: undefined } : {}) });
  if (later) set({});
}
export const peerState = (person: string): { changed: boolean; checked: string | null } => { const known = readPeers()[person]; return { changed: Boolean(known?.changed), checked: known?.checked ?? null }; };
export function settlePeer(person: string, checked?: string | null): void {
  const known = readPeers()[person];
  if (known) { writePeer(person, { ...known, changed: undefined, ...(checked === undefined ? {} : { checked: checked ?? undefined }) }); set({}); }
}

/** Quiénes están en cada chat, según lo que se ve en pantalla. */
const members = new Map<string, Set<string>>();
export const expectMembers = (chat: string, people: string[]): void => { members.set(`${sealUser()}:${chat}`, new Set(people)); };
/** Una llave de más dejaría leer a alguien que no aparece en el chat: se detiene el envío, aunque la mande el servidor. */
export function checkKeys(keys: ChatKey[], me: string, mine: string[], known: Set<string> | undefined): 'ok' | 'mine' | 'extra' {
  if (new Set(keys.map(({ user }) => user)).size !== keys.length) return 'extra';
  if (keys.some(({ user, id }) => user === me && !mine.includes(id))) return 'mine';
  return known && keys.some(({ user }) => user !== me && !known.has(user)) ? 'extra' : 'ok';
}

const KEYS_MS = 30_000;
const chats = new Map<string, { at: number; keys: ChatKey[] }>();
/** Llaves vigentes de un chat. Se comprueba que cada una corresponda a su nombre. */
export async function chatKeys(chat: string, fresh = false): Promise<ChatKey[]> {
  const name = `${sealUser()}:${chat}`;
  const known = chats.get(name);
  if (known && !fresh && Date.now() - known.at < KEYS_MS) return known.keys;
  const { keys } = await networkApi.chatKeys(chat);
  const answer = checkKeys(keys, sealUser(), vault.keys.map((key) => key.id), members.get(name));
  // Otro dispositivo empezó con una llave nueva: hay que abrirla aquí antes de seguir.
  if (answer === 'mine') throw Object.assign(new Error('Abre tus chats con tu código para poder escribir.'), { code: 'KEYS_CHANGED' });
  if (answer === 'extra') throw new Error('Cambió quiénes están en este chat. Vuelve a abrirlo antes de escribir.');
  for (const key of keys) { if (await keyName(key.public) !== key.id) throw new Error('La llave de una persona del chat no coincide. No se envió.'); notePeer(key.user, key.id); }
  chats.set(name, { at: Date.now(), keys });
  return keys;
}
