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
