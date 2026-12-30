import { config } from '../config.js';

export interface CallServer { urls: string | string[]; username?: string; credential?: string }
const STUN: CallServer = { urls: ['stun:stun.cloudflare.com:3478'] };
/** Las llamadas cortan antes; el permiso no necesita durar un día. */
const TTL_SECONDS = 6 * 3_600;

/** El puerto 53 lo bloquean los navegadores y sólo retrasa la conexión. */
export function usableServers(servers: CallServer[]): CallServer[] {
  return servers.flatMap((server) => {
    const urls = [server.urls].flat().filter((url) => /^(?:stun|turns?):/.test(url) && !/:53(?:\?|$)/.test(url));
    return urls.length ? [{ ...server, urls }] : [];
  });
}

/** Servidores para que dos teléfonos se encuentren. Con las claves de Cloudflare incluye relevo (TURN). */
export async function callServers(): Promise<CallServer[]> {
  const { CLOUDFLARE_TURN_KEY_ID: key, CLOUDFLARE_TURN_API_TOKEN: token } = config;
  if (!key || !token) return [STUN];
  try {
    const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(key)}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TTL_SECONDS }), signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) { console.warn('turn unavailable', response.status); return [STUN]; }
    const { iceServers } = await response.json() as { iceServers?: CallServer | CallServer[] };
    const servers = usableServers([iceServers ?? []].flat());
    return servers.length ? servers : [STUN];
  } catch (error) { console.warn('turn unavailable', (error as Error).name); return [STUN]; }
}
