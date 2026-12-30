/** Cifrado de los chats. Sólo WebCrypto, sin nada propio: P-256 para acordar la llave,
 * HKDF para derivarla y AES-256-GCM para cerrar. Este archivo no conoce la red ni la app. */
import type { KeyBackup, Sealed } from '@vitamate/domain';

type Bytes = Uint8Array<ArrayBuffer>;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const text = new TextEncoder();
const { subtle } = globalThis.crypto ?? ({} as Crypto);
const random = (size: number): Bytes => crypto.getRandomValues(new Uint8Array(size));

export function toBase64(value: ArrayBuffer | Bytes): string {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  let out = '';
  for (let from = 0; from < bytes.length; from += 0x8000) out += String.fromCharCode(...bytes.subarray(from, from + 0x8000));
  return btoa(out);
}
export const fromBase64 = (value: string): Bytes => Uint8Array.from(atob(value), (letter) => letter.charCodeAt(0));
const hex = (value: ArrayBuffer) => [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export interface Identity { id: string; public: string; private: string; code: string }
export interface Recipient { id: string; public: string }

/** El nombre de una llave es su huella: quien la recibe la comprueba, no se fía del servidor. */
export const keyName = async (value: string): Promise<string> => hex(await subtle.digest('SHA-256', fromBase64(value))).slice(0, 32);

async function derive(secret: ArrayBuffer | Bytes, salt: Bytes, info: string, use: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const base = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: text.encode(info) }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}
async function agree(mine: string, theirs: string): Promise<ArrayBuffer> {
  const [secret, open] = await Promise.all([subtle.importKey('pkcs8', fromBase64(mine), CURVE, false, ['deriveBits']), subtle.importKey('raw', fromBase64(theirs), CURVE, false, [])]);
  return subtle.deriveBits({ name: 'ECDH', public: open }, secret, 256);
}

// ---------- Identidad y código de recuperación ----------

// Sin letras que se confunden al copiarlas a mano.
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE = 28;
/** 28 letras de 32 posibles: 140 bits. No se puede adivinar aunque alguien tenga la copia cerrada. */
export const newCode = (): string => Array.from(random(CODE), (byte) => LETTERS[byte & 31]).join('');
export const cleanCode = (value: string): string => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const isCode = (value: string): boolean => cleanCode(value).length === CODE && [...cleanCode(value)].every((letter) => LETTERS.includes(letter));
export const showCode = (value: string): string => value.match(/.{1,4}/g)?.join(' ') ?? '';

export async function newIdentity(): Promise<Identity> {
  const pair = await subtle.generateKey(CURVE, true, ['deriveBits']);
  const open = toBase64(await subtle.exportKey('raw', pair.publicKey));
  return { id: await keyName(open), public: open, private: toBase64(await subtle.exportKey('pkcs8', pair.privateKey)), code: newCode() };
}

const backupInfo = (user: string, id: string) => `vitamate/respaldo/1|${user}|${id}`;
export async function sealBackup(user: string, identity: Identity): Promise<KeyBackup> {
  const [salt, iv] = [random(32), random(12)];
  const key = await derive(text.encode(cleanCode(identity.code)), salt, backupInfo(user, identity.id), 'encrypt');
  return { v: 1, n: toBase64(salt), i: toBase64(iv), c: toBase64(await subtle.encrypt({ name: 'AES-GCM', iv }, key, fromBase64(identity.private))) };
}
/** Nulo si el código no es. También se comprueba que la llave recuperada sea la mitad de la pública. */
export async function openBackup(user: string, open: Recipient, backup: KeyBackup, code: string): Promise<Identity | null> {
  try {
    const key = await derive(text.encode(cleanCode(code)), fromBase64(backup.n), backupInfo(user, open.id), 'decrypt');
    const secret = toBase64(await subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(backup.i) }, key, fromBase64(backup.c)));
    const other = await newIdentity();
    const [one, two] = await Promise.all([agree(secret, other.public), agree(other.private, open.public)]);
    if (hex(one) !== hex(two) || await keyName(open.public) !== open.id) return null;
    return { id: open.id, public: open.public, private: secret, code: cleanCode(code) };
  } catch { return null; }
}

// ---------- Mensajes ----------

/** A qué mensaje pertenece el sobre. Si el servidor lo mueve a otro chat, a otra persona o le cambia el tipo, no abre. */
export interface Place { id: string; from: string; to: string; temporary?: boolean; once?: boolean }
const placeText = ({ id, from, to, temporary, once }: Place) => `vitamate/mensaje/1|${id}|${from}|${to}|${temporary ? 1 : 0}|${once ? 1 : 0}`;
const wrapInfo = (from: string, to: string) => `vitamate/llave/1|${from}|${to}`;
const PAD = 160;

export async function sealMessage(content: unknown, place: Place, me: Pick<Identity, 'id' | 'private'>, people: Recipient[]): Promise<Sealed> {
  const [key, salt, iv] = [random(32), random(32), random(12)];
  const plain = text.encode(JSON.stringify(content));
  // Relleno: el tamaño del sobre no delata si fue un «sí» o un «no».
  const padded = new Uint8Array(Math.ceil((plain.length + 1) / PAD) * PAD).fill(32);
  padded.set(plain);
  const where = text.encode(placeText(place));
  const body = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: where }, await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), padded);
  // Cada copia de la llave queda atada a este contenido: nadie del grupo puede usarla para firmar otra cosa.
  const seal = await bind(where, iv, body);
  const w: Sealed['w'] = {};
  await Promise.all(people.map(async (person) => {
    if (await keyName(person.public) !== person.id) throw new Error('La llave de una persona del chat no coincide. No se envió.');
    const wrap = await derive(await agree(me.private, person.public), salt, wrapInfo(me.id, person.id), 'encrypt');
    const nonce = random(12);
    w[person.id] = { i: toBase64(nonce), k: toBase64(await subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: seal }, wrap, key)) };
  }));
  return { v: 1, s: me.id, n: toBase64(salt), i: toBase64(iv), c: toBase64(body), w };
}
async function bind(where: Bytes, iv: Bytes, body: ArrayBuffer): Promise<Bytes> {
  const all = new Uint8Array(where.length + iv.length + body.byteLength);
  all.set(where); all.set(iv, where.length); all.set(new Uint8Array(body), where.length + iv.length);
  return new Uint8Array(await subtle.digest('SHA-256', all));
}

export async function openMessage<T>(sealed: Sealed, place: Place, mine: Array<Pick<Identity, 'id' | 'private'>>): Promise<T> {
  const me = mine.find(({ id }) => sealed.w[id]);
  if (!me) throw Object.assign(new Error('Falta la llave.'), { code: 'locked' });
  if (sealed.v !== 1 || !sealed.p || await keyName(sealed.p) !== sealed.s) throw new Error('La llave no coincide.');
  const [where, iv, body] = [text.encode(placeText(place)), fromBase64(sealed.i), fromBase64(sealed.c)];
  const wrap = await derive(await agree(me.private, sealed.p), fromBase64(sealed.n), wrapInfo(sealed.s, me.id), 'decrypt');
  const copy = sealed.w[me.id];
  const key = await subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(copy.i), additionalData: await bind(where, iv, body.buffer) }, wrap, fromBase64(copy.k));
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: where }, await subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']), body);
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

// ---------- Archivos ----------

export async function sealFile(data: ArrayBuffer): Promise<{ data: ArrayBuffer; key: string; iv: string }> {
  const [key, iv] = [random(32), random(12)];
  return { data: await subtle.encrypt({ name: 'AES-GCM', iv }, await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), data), key: toBase64(key), iv: toBase64(iv) };
}
export const openFile = async (data: BufferSource, key: string, iv: string): Promise<ArrayBuffer> =>
  subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, await subtle.importKey('raw', fromBase64(key), 'AES-GCM', false, ['decrypt']), data);

// ---------- Comprobación entre dos personas ----------

/** Sesenta números, iguales en los dos teléfonos sólo si nadie se metió en medio. */
export async function safetyCode(one: Recipient & { user: string }, two: Recipient & { user: string }): Promise<string[]> {
  const parts = [one, two].sort((a, b) => a.user.localeCompare(b.user)).map(({ user, public: open }) => `${user}:${open}`);
  const digest = new Uint8Array(await subtle.digest('SHA-512', text.encode(`vitamate/comparar/1|${parts.join('|')}`)));
  return Array.from({ length: 12 }, (_, index) => String(digest.subarray(index * 5, index * 5 + 5).reduce((sum, byte) => sum * 256 + byte, 0) % 100_000).padStart(5, '0'));
}
