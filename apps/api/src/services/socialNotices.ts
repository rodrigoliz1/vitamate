import { noticePath, noticeText, type SocialCall, type SocialNotice } from '@vitamate/domain';
import { deactivateNotificationDevice, notificationDevicesForUser } from '../repositories/notificationRepository.js';
import { networkRepository } from '../repositories/networkRepository.js';
import { apnsConfigured, sendApplePush } from './apns.js';
import { callSocial } from '../repositories/socialRepository.js';
import { requireSupabase } from './supabase.js';

export interface PhoneNotice { id: string; title: string; body: string; path: string; thread: string }

/** Cada aviso como lo muestra el teléfono: quién, qué y a dónde lleva. */
export function phoneNotice(notice: SocialNotice, english: boolean): PhoneNotice {
  return { id: notice.id, title: notice.group ? `${notice.actor.name} · ${notice.group.name}` : notice.actor.name, body: noticeText(notice, english), path: noticePath(notice), thread: notice.kind === 'message' ? `chat.${notice.group?.id ?? notice.actor.id}` : `social.${notice.kind}` };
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
        // Un teléfono que falla no repite el aviso en los demás.
        const result = await sendApplePush({ token: device.token, environment: device.environment, title, body, path, thread, badge: counts.notices + counts.chats, id: `social.${notice.id}` }).catch((error: Error) => ({ status: 0, reason: error.message }));
        if (result.status === 200) accepted.add(notice.id);
        if (result.status === 410 || result.reason === 'BadDeviceToken' || result.reason === 'Unregistered') await deactivateNotificationDevice(device.id);
      })));
      // Lo que Apple no aceptó se queda pendiente para el siguiente intento.
      if (accepted.size) await networkRepository.shownNotices(recipient, [...accepted]);
    } catch (error) { console.warn('social push failed', (error as Error).name); }
  }));
}

/** Una llamada entrante avisa aunque la app esté cerrada; al abrirla, sigue sonando ahí. */
export async function pushCall(callee: string, callId: string): Promise<void> {
  if (!apnsConfigured()) return;
  try {
    const devices = await notificationDevicesForUser(callee);
    if (!devices.length) return;
    const [call, { data }] = await Promise.all([
      callSocial<SocialCall | null>('social_call_ringing', { p_user: callee }),
      requireSupabase().from('profiles').select('locale').eq('id', callee).maybeSingle(),
    ]);
    if (call?.id !== callId) return;
    const english = (data as { locale?: string } | null)?.locale === 'en-US';
    const body = call.video ? english ? 'Incoming video call' : 'Videollamada entrante' : english ? 'Incoming call' : 'Llamada entrante';
    await Promise.all(devices.map(async (device) => {
      const result = await sendApplePush({ token: device.token, environment: device.environment, title: call.person.name, body, path: '/social', thread: 'social.call', id: `call.${callId}`, lives: 40 }).catch(() => null);
      if (result && (result.status === 410 || result.reason === 'BadDeviceToken' || result.reason === 'Unregistered')) await deactivateNotificationDevice(device.id);
    }));
  } catch (error) { console.warn('call push failed', (error as Error).name); }
}
