import { createHash, createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { openRecord, recordId, sealRecord, vaultKeys, type Keys } from './healthVault.js';
import { config } from '../config.js';

const refuse = () => Object.assign(new Error('VITAMATE PRO todavía no está disponible.'), { statusCode: 503, code: 'PRO_UNAVAILABLE', exposeMessage: true });
let cached: { secret: string; keys: Keys; previous: Keys | null } | null = null;
function keys() {
  if (!config.HEALTH_DATA_KEY) throw refuse();
  if (cached?.secret !== config.HEALTH_DATA_KEY) {
    const made = vaultKeys(config.HEALTH_DATA_KEY, 'pro');
    if (!made) throw refuse();
    cached = { secret: config.HEALTH_DATA_KEY, keys: made, previous: config.HEALTH_DATA_KEY_PREVIOUS ? vaultKeys(config.HEALTH_DATA_KEY_PREVIOUS, 'pro') : null };
  }
  return cached;
}
/**
 * `owner` es la relación (o la cuenta, en lo que no pertenece a una): un renglón copiado a otra relación no se abre.
 * Al cambiar de llave, lo anterior se sigue leyendo con HEALTH_DATA_KEY_PREVIOUS.
 */
export const seal = (owner: string, kind: string, key: string, value: unknown): string => sealRecord(keys().keys, owner, { kind, key, at: '', value }, 'z1').payload;
export function unseal<T>(owner: string, kind: string, key: string, payload: string | null | undefined): T | null {
  if (!payload) return null;
  const { keys: current, previous } = keys();
  try { return openRecord(current, owner, recordId(current, owner, kind, key), payload).value as T; }
  catch (error) { if (!previous) throw error; return openRecord(previous, owner, recordId(previous, owner, kind, key), payload).value as T; }
}

const mark = (secret: string, text: string) => createHmac('sha256', Buffer.from(hkdfSync('sha256', secret, '', 'vitamate-pro-backup', 32))).update(text).digest('base64url');
/** Sello de un respaldo: no lo oculta, demuestra que salió de VITAMATE y que nadie lo cambió. */
export const signBackup = (text: string): string => { keys(); return mark(config.HEALTH_DATA_KEY!, text); };
export function checkBackup(text: string, seal: string): boolean {
  keys();
  return [config.HEALTH_DATA_KEY, config.HEALTH_DATA_KEY_PREVIOUS].some((secret) => { if (!secret) return false; const good = Buffer.from(mark(secret, text)), given = Buffer.from(seal); return good.length === given.length && timingSafeEqual(good, given); });
}
/** El mismo dato restaurado en la misma cuenta siempre recibe el mismo identificador: repetirlo no lo duplica. */
export function derivedId(...parts: string[]): string {
  const hex = createHash('sha256').update(parts.join('|')).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
