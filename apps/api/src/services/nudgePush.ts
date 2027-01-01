import { deactivateNotificationDevice, notificationDevicesForUser } from '../repositories/notificationRepository.js';
import { apnsConfigured, deadToken, sendApplePush } from './apns.js';
import { pickNudge, type NudgePerson } from './nudges.js';
import { requireSupabase } from './supabase.js';

/** La función vive 60 segundos: se deja de empezar antes. Quien falte entra en la siguiente hora, primero en la lista. */
const BUDGET_MS = 40_000;
export async function sendNudges(now = new Date(), send: typeof sendApplePush = sendApplePush, on = apnsConfigured()): Promise<number> {
  if (!on) return 0;
  const db = requireSupabase(), from = Date.now(), at = now.toISOString();
  const { data, error } = await db.rpc('nudge_people', { p_now: at });
  if (error) throw new Error(error.message);
  const people = data as NudgePerson[];
  let sent = 0;
  for (let index = 0; index < people.length && Date.now() - from < BUDGET_MS; index += 10) await Promise.all(people.slice(index, index + 10).map(async (person) => {
    try {
      const nudge = pickNudge(person);
      if (!nudge) return;
      const { data: id } = await db.rpc('nudge_take', { p_user: person.user, p_kind: nudge.kind, p_variant: nudge.variant, p_now: at }) as { data: string | null };
      if (!id) return;
      const phones = await notificationDevicesForUser(person.user, 'ios', 1);
      const results = await Promise.all(phones.map(async (phone) => {
        // Mañana ya no viene al caso: si el teléfono está apagado, caduca en cuatro horas.
        const result = await send({ token: phone.token, environment: phone.environment, title: nudge.title, body: nudge.body, path: nudge.path, thread: 'vitamate.nudge', id: `nudge.${nudge.kind}`, nudge: id, lives: 4 * 3_600 }).catch(() => null);
        if (deadToken(result)) await deactivateNotificationDevice(phone.id);
        return result?.status === 200;
      }));
      if (results.includes(true)) sent += 1; else await db.rpc('nudge_drop', { p_id: id });
    } catch (error) { console.warn('nudge failed', (error as Error).name); }
  }));
  await db.rpc('nudge_clean', {});
  return sent;
}
