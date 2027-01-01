import { createHmac, timingSafeEqual } from 'node:crypto';
import { RUN_SPORT_IDS, shareLines, visibleParts, type PrivacyZone, type RunActivity, type RunAnalysis, type RunSportId, type SharePrivacy } from '@vitamate/domain/run';
import type { RunCard } from '@vitamate/domain';
import { z } from 'zod';
import { vaultKeys, type Keys } from './healthVault.js';

/** La tarjeta que sale de la cuenta se arma aquí, con el recorrido guardado y las zonas ocultas de la persona. El teléfono sólo la transporta. */
export function runCard(run: RunActivity, analysis: RunAnalysis | null, zones: readonly PrivacyZone[], privacy: SharePrivacy, record?: string): Omit<RunCard, 'seal'> {
  const { meters, active, pace, up, hr, kcal } = run.summary;
  return {
    kind: 'run', title: run.title, sport: run.sport, meters: Math.round(meters), seconds: Math.round(active), pace: pace === null ? null : Math.round(pace), up: up === null ? null : Math.round(up),
    lines: analysis ? shareLines(visibleParts(analysis.points, zones, privacy)) : [],
    ...(privacy.hideBody ? {} : { ...(hr ? { hr: Math.round(hr) } : {}), ...(kcal ? { kcal: Math.round(kcal) } : {}) }), ...(record ? { record } : {}),
  };
}
const number = (most: number) => z.number().finite().min(0).max(most);
export const runCardSchema = z.object({
  kind: z.literal('run'), title: z.string().trim().min(1).max(80), sport: z.enum(RUN_SPORT_IDS as [RunSportId, ...RunSportId[]]), meters: number(2_000_000), seconds: number(604_800), pace: number(36_000).nullable(), up: number(30_000).nullable(),
  lines: z.array(z.string().min(4).max(8_000).regex(/^[?-~]+$/)).max(20), hr: number(260).optional(), kcal: number(30_000).optional(), record: z.string().max(40).optional(), seal: z.string().max(60).optional(),
}).strict();

const text = ({ kind, title, sport, meters, seconds, pace, up, lines, hr, kcal, record }: RunCard) => JSON.stringify([kind, title, sport, meters, seconds, pace, up, lines, hr ?? null, kcal ?? null, record ?? null]);
const sign = (keys: Keys, user: string, card: RunCard) => createHmac('sha256', keys.index).update(`card\n${user}\n${text(card)}`).digest('base64url');
export const sealCard = (keys: Keys, user: string, card: RunCard): RunCard => ({ ...card, seal: sign(keys, user, card) });

/** Sin la firma no se publica: así ningún recorrido llega a otra persona sin pasar por el recorte. Devuelve la tarjeta ya sin firma. */
export function assertRunCard<T>(user: string, card: T, keys = vaultKeys(undefined, 'run')): T {
  const run = card as unknown as RunCard | null;
  if (run?.kind !== 'run') return card;
  const { seal = '', ...clean } = run;
  const right = keys ? Buffer.from(sign(keys, user, run)) : null, given = Buffer.from(seal);
  if (!right || right.length !== given.length || !timingSafeEqual(right, given)) throw Object.assign(new Error('Vuelve a preparar tu actividad para compartirla.'), { statusCode: 409, code: 'RUN_CARD', exposeMessage: true });
  return clean as unknown as T;
}

// ---------- VITA LIVE con la pantalla bloqueada ----------
// La página está detenida y la sesión de la cuenta puede vencer: el iPhone manda su posición con una llave que sólo sirve
// para esta actividad, sólo para escribir y sólo hasta que termina.
const mac = (keys: Keys, user: string, live: string, until: number) => createHmac('sha256', keys.index).update(`live\n${user}\n${live}\n${until}`).digest('base64url');
export const liveKey = (keys: Keys, user: string, live: string, until: number): string => `${user}.${until}.${mac(keys, user, live, until)}`;
/** De quién es la llave, o nulo si no sirve para esta actividad. */
export function liveOwner(keys: Keys, live: string, key: string, now = Date.now()): string | null {
  const [user = '', until = '', given = ''] = key.split('.');
  if (!(Number(until) > now)) return null;
  const right = Buffer.from(mac(keys, user, live, Number(until))), got = Buffer.from(given);
  return right.length === got.length && timingSafeEqual(right, got) ? user : null;
}
