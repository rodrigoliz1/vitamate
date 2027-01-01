import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { config } from '../config.js';

/**
 * Cifra cada registro antes de guardarlo. Quien vea la base o una copia de seguridad sólo encuentra texto ilegible.
 * No es cifrado de extremo a extremo: la API tiene la llave (HEALTH_DATA_KEY). Si esa llave se pierde, los datos también.
 */
export interface VaultRecord { kind: string; key: string; at: string; value: unknown }
/** `z1` va comprimido antes de cifrar: recorridos y fotos. */
type Version = 'v1' | 'z1';
const MOST = 30_000_000;

/** Cada módulo tiene sus propias llaves: lo sellado en uno no se abre en otro. */
export function vaultKeys(secret = config.HEALTH_DATA_KEY, area: 'cycle' | 'run' | 'pro' = 'cycle'): { seal: Buffer; index: Buffer; /** Huella corta: dice con qué llave quedó una cuenta, sin revelarla. */ mark: string } | null {
  if (!secret) return null;
  const master = Buffer.from(secret, 'base64');
  if (master.length !== 32) return null;
  const derive = (purpose: string) => Buffer.from(hkdfSync('sha256', master, `vitamate-${area}`, purpose, 32));
  return { seal: derive('seal'), index: derive('index'), mark: derive('mark').toString('base64url').slice(0, 16) };
}
export type Keys = NonNullable<ReturnType<typeof vaultKeys>>;

export const recordId = (keys: Keys, user: string, kind: string, key: string): string => createHmac('sha256', keys.index).update(`${user}\n${kind}\n${key}`).digest('base64url');

/** La cuenta y el identificador van sellados con el contenido: un renglón copiado a otra cuenta no se puede abrir. */
export function sealRecord(keys: Keys, user: string, record: VaultRecord, version: Version = 'v1'): { id: string; payload: string; at: string } {
  const id = recordId(keys, user, record.kind, record.key);
  const iv = randomBytes(12), text = Buffer.from(JSON.stringify(record), 'utf8');
  const cipher = createCipheriv('aes-256-gcm', keys.seal, iv).setAAD(Buffer.from(`${version}\n${user}\n${id}`));
  const body = Buffer.concat([cipher.update(version === 'z1' ? deflateRawSync(text) : text), cipher.final()]);
  return { id, payload: `${version}.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')}`, at: record.at };
}
export function openRecord<T extends VaultRecord = VaultRecord>(keys: Keys, user: string, id: string, payload: string): T {
  const [version, body] = payload.split('.');
  if ((version !== 'v1' && version !== 'z1') || !body) throw new Error('Registro cifrado con una versión desconocida.');
  const bytes = Buffer.from(body, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', keys.seal, bytes.subarray(0, 12)).setAAD(Buffer.from(`${version}\n${user}\n${id}`)).setAuthTag(bytes.subarray(12, 28));
  const text = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
  return JSON.parse((version === 'z1' ? inflateRawSync(text, { maxOutputLength: MOST }) : text).toString('utf8')) as T;
}

/** Vuelve a cifrar con la llave nueva lo que se selló con la anterior. Lo que ya estaba al día se deja igual. */
export function resealRecord(previous: Keys, next: Keys, user: string, row: { id: string; payload: string }): { old: string; id: string; payload: string } | null {
  try { openRecord(next, user, row.id, row.payload); return null; } catch { /* Sigue con la llave anterior. */ }
  const { id, payload } = sealRecord(next, user, openRecord(previous, user, row.id, row.payload), row.payload.startsWith('z1') ? 'z1' : 'v1');
  return { old: row.id, id, payload };
}
