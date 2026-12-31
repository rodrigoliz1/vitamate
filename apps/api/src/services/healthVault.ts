import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { config } from '../config.js';

/**
 * Cifra cada registro antes de guardarlo. Quien vea la base o una copia de seguridad sólo encuentra texto ilegible.
 * No es cifrado de extremo a extremo: la API tiene la llave (HEALTH_DATA_KEY). Si esa llave se pierde, los datos también.
 */
export interface VaultRecord { kind: string; key: string; at: string; value: unknown }
const VERSION = 'v1';

export function vaultKeys(secret = config.HEALTH_DATA_KEY): { seal: Buffer; index: Buffer } | null {
  if (!secret) return null;
  const master = Buffer.from(secret, 'base64');
  if (master.length !== 32) return null;
  const derive = (purpose: string) => Buffer.from(hkdfSync('sha256', master, 'vitamate-cycle', purpose, 32));
  return { seal: derive('seal'), index: derive('index') };
}
type Keys = NonNullable<ReturnType<typeof vaultKeys>>;

export const recordId = (keys: Keys, user: string, kind: string, key: string): string => createHmac('sha256', keys.index).update(`${user}\n${kind}\n${key}`).digest('base64url');

/** La cuenta y el identificador van sellados con el contenido: un renglón copiado a otra cuenta no se puede abrir. */
export function sealRecord(keys: Keys, user: string, record: VaultRecord): { id: string; payload: string; at: string } {
  const id = recordId(keys, user, record.kind, record.key);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keys.seal, iv).setAAD(Buffer.from(`${VERSION}\n${user}\n${id}`));
  const body = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);
  return { id, payload: `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')}`, at: record.at };
}
export function openRecord(keys: Keys, user: string, id: string, payload: string): VaultRecord {
  const [version, body] = payload.split('.');
  if (version !== VERSION || !body) throw new Error('Registro cifrado con una versión desconocida.');
  const bytes = Buffer.from(body, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', keys.seal, bytes.subarray(0, 12)).setAAD(Buffer.from(`${VERSION}\n${user}\n${id}`)).setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')) as VaultRecord;
}
