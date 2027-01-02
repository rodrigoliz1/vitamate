import { callerName, noticePath, noticeText, replyTarget, type SocialCall, type SocialNotice } from '@vitamate/domain';
import { deactivateNotificationDevice, notificationDevicesForUser } from '../repositories/notificationRepository.js';
import { networkRepository } from '../repositories/networkRepository.js';
import { config } from '../config.js';
import { apnsConfigured, deadToken, sendApplePush, sendCallPush } from './apns.js';
import { callKey, callKeyOwner, messageKey, messageKeyOwner } from './callKey.js';
import { callSocial } from '../repositories/socialRepository.js';
import { requireSupabase } from './supabase.js';

export interface PhoneNotice { id: string; title: string; body: string; path: string; thread: string; /** A quién se contesta desde la notificación. */ chat?: string; temporary?: boolean }

/** Cada aviso como lo muestra el teléfono: quién, qué y a dónde lleva. */
export function phoneNotice(notice: SocialNotice, english: boolean): PhoneNotice {
  return { id: notice.id, title: notice.group ? `${notice.actor.name} · ${notice.group.name}` : notice.actor.name, body: noticeText(notice, english), path: noticePath(notice), thread: notice.kind === 'message' ? `chat.${notice.group?.id ?? notice.actor.id}` : `social.${notice.kind}`, ...replyTarget(notice) };
}

/** Manda por push lo pendiente de cada persona. Sin la llave APNs (cuenta de
 * pago de Apple) lo deja en la bandeja: lo muestra la app o la revisión en
 * segundo plano. Nunca hace fallar la acción que originó el aviso. */
export async function pushPending(recipients: string[]): Promise<void> {
  if (!apnsConfigured()) return;
  await Promise.all([...new Set(recipients)].map(async (recipient) => {
    try {
      // Sin teléfono registrado no se toma nada: así no se pierde.
      const devices = await notificationDevicesForUser(recipient);
      if (!devices.length) return;
      const [notices, counts, { data }] = await Promise.all([
        networkRepository.claimNotices(recipient, true),
        networkRepository.counts(recipient),
        requireSupabase().from('profiles').select('locale').eq('id', recipient).maybeSingle(),
      ]);
      const english = (data as { locale?: string } | null)?.locale === 'en-US';
      const accepted = new Set<string>();
      await Promise.all(notices.flatMap((notice) => devices.map(async (device) => {
        const { title, body, path, thread } = phoneNotice(notice, english);
        const reply = replyTarget(notice);
        const receipt = notice.kind === 'message' && notice.entity ? { message: notice.entity, key: messageKey(callSecret(), recipient, notice.entity) } : null;
        // Un teléfono que falla no repite el aviso en los demás.
        const result = await sendApplePush({ token: device.token, environment: device.environment, title, body, path, thread, reply, receipt, badge: counts.notices + counts.chats, id: `social.${notice.id}` }).catch((error: Error) => ({ status: 0, reason: error.message }));
        if (result.status === 200) accepted.add(notice.id);
        if (deadToken(result)) await deactivateNotificationDevice(device.id);
      })));
      // Lo que Apple no aceptó se queda pendiente para el siguiente intento.
      if (accepted.size) await networkRepository.shownNotices(recipient, [...accepted]);
    } catch (error) { console.warn('social push failed', (error as Error).name); }
  }));
}

const callSecret = (): string => { if (!config.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Falta la llave del servidor.'); return config.SUPABASE_SERVICE_ROLE_KEY; };
/** De quién es la llave que el teléfono recibió con la llamada. */
export const phoneOwner = (key: unknown, callId: string): string | null => config.SUPABASE_SERVICE_ROLE_KEY ? callKeyOwner(callSecret(), key, callId) : null;

/** De quién es la llave que llegó con la notificación de ese mensaje. */
export const receiptOwner = (key: unknown, message: string): string | null => config.SUPABASE_SERVICE_ROLE_KEY ? messageKeyOwner(callSecret(), key, message) : null;

/** Suena en los teléfonos como llamada. Dice si Apple aceptó al menos uno. */
async function ringPhones(callee: string, call: { call: string; name: string; key?: string; ended?: boolean }, lives: number): Promise<boolean> {
  const phones = await notificationDevicesForUser(callee, 'ios_voip');
  const results = await Promise.all(phones.map(async (phone) => {
    const result = await sendCallPush(phone, call, lives).catch(() => null);
    if (deadToken(result)) await deactivateNotificationDevice(phone.id);
    return result?.status === 200;
  }));
  return results.includes(true);
}

/** Una llamada entrante suena aunque la app esté cerrada. En un teléfono sin la app al día, llega como notificación. */
export async function pushCall(callee: string, callId: string): Promise<void> {
  if (!apnsConfigured()) return;
  try {
    const [call, { data }] = await Promise.all([
      callSocial<SocialCall | null>('social_call_ringing', { p_user: callee }),
      requireSupabase().from('profiles').select('locale').eq('id', callee).maybeSingle(),
    ]);
    if (call?.id !== callId) return;
    const english = (data as { locale?: string } | null)?.locale === 'en-US';
    if (await ringPhones(callee, { call: callId, name: callerName(call.person.name, call.video, english), key: callKey(callSecret(), callee, callId) }, 30)) return;
    const devices = await notificationDevicesForUser(callee);
    const body = call.video ? english ? 'Incoming video call' : 'Videollamada entrante' : english ? 'Incoming call' : 'Llamada entrante';
    await Promise.all(devices.map(async (device) => {
      const result = await sendApplePush({ token: device.token, environment: device.environment, title: call.person.name, body, path: '/social', thread: 'social.call', id: `call.${callId}`, lives: 40 }).catch(() => null);
      if (deadToken(result)) await deactivateNotificationDevice(device.id);
    }));
  } catch (error) { console.warn('call push failed', (error as Error).name); }
}

/** El teléfono revisa solo si la llamada sigue, pero iOS puede pausarlo tras medio minuto: entonces se le avisa. */
const ALONE_MS = 20_000;
export async function pushCallOver(call: Pick<SocialCall, 'id' | 'createdAt' | 'state'>, callee: string): Promise<void> {
  if (!apnsConfigured() || !['cancelled', 'missed'].includes(call.state) || Date.now() - Date.parse(call.createdAt) < ALONE_MS) return;
  try { await ringPhones(callee, { call: call.id, name: 'VITAMATE', ended: true }, 15); } catch (error) { console.warn('call push failed', (error as Error).name); }
}
