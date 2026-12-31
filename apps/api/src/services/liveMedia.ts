import { config } from '../config.js';

/** Servidor de medios (Cloudflare Realtime): quien transmite sube un solo video y de ahí lo ven todas las personas.
 * Sin sus claves, la transmisión va directo de teléfono a teléfono y caben pocas. */
interface Description { type: 'offer' | 'answer'; sdp: string }
interface Reply { sessionId?: string; sessionDescription?: Description; requiresImmediateRenegotiation?: boolean; errorCode?: string; tracks?: Array<{ trackName?: string; errorCode?: string }> }
export interface Published { session: string; tracks: string[] }

export const mediaNetwork = (): boolean => Boolean(config.CLOUDFLARE_SFU_APP_ID && config.CLOUDFLARE_SFU_APP_SECRET);
const waiting = () => Object.assign(new Error('La transmisión se está preparando.'), { statusCode: 409, code: 'LIVE_WAIT' });

async function call(method: 'POST' | 'PUT', path: string, body?: unknown): Promise<Reply> {
  const response = await fetch(`https://rtc.live.cloudflare.com/v1/apps/${encodeURIComponent(config.CLOUDFLARE_SFU_APP_ID ?? '')}/sessions/${path}`, {
    method, headers: { Authorization: `Bearer ${config.CLOUDFLARE_SFU_APP_SECRET}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10_000),
  });
  const reply = await response.json().catch(() => ({})) as Reply;
  if (!response.ok || reply.errorCode) { console.warn('live media', response.status, reply.errorCode ?? ''); throw waiting(); }
  return reply;
}
const open = async (): Promise<string> => { const { sessionId } = await call('POST', 'new'); if (!sessionId) throw waiting(); return sessionId; };
const at = (session: string) => encodeURIComponent(session);

export async function publishLive(sdp: string, tracks: Array<{ mid: string; kind: 'audio' | 'video' }>): Promise<{ media: Published; answer: Description }> {
  const session = await open();
  const named = tracks.map(({ mid, kind }) => ({ location: 'local', mid, trackName: kind }));
  const { sessionDescription } = await call('POST', `${at(session)}/tracks/new`, { sessionDescription: { type: 'offer', sdp }, tracks: named });
  if (!sessionDescription) throw waiting();
  return { media: { session, tracks: named.map(({ trackName }) => trackName) }, answer: sessionDescription };
}
export async function watchLive({ session: from, tracks }: Published): Promise<{ session: string; offer: Description }> {
  const session = await open();
  const reply = await call('POST', `${at(session)}/tracks/new`, { tracks: tracks.map((trackName) => ({ location: 'remote', sessionId: from, trackName })) });
  // Si quien transmite todavía se está conectando, se vuelve a pedir en un momento.
  if (!reply.sessionDescription || reply.tracks?.some(({ errorCode }) => errorCode)) throw waiting();
  return { session, offer: reply.sessionDescription };
}
export const answerLive = (session: string, sdp: string): Promise<unknown> => call('PUT', `${at(session)}/renegotiate`, { sessionDescription: { type: 'answer', sdp } });
