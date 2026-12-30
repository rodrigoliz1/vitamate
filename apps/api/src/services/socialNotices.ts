import { CHEERS, type CheerKind } from '@vitamate/domain';
import { deactivateNotificationDevice, notificationDevicesForUser } from '../repositories/notificationRepository.js';
import { apnsConfigured, sendApplePush } from './apns.js';
import { requireSupabase } from './supabase.js';

type Notice = { type: 'request' | 'accepted' | 'challenge' } | { type: 'cheer'; kind: CheerKind };

const CHEERS_EN: Record<CheerKind, string> = { great: 'You’re doing great!', streak: 'Keep that streak going!', train: 'Training today?', steady: 'So consistent!', congrats: 'Congratulations!', rest: 'Rest counts too' };

export function noticeText(notice: Notice, name: string, english: boolean): string {
  if (notice.type === 'cheer') return english ? `${name}: ${CHEERS_EN[notice.kind]}` : `${name}: ${CHEERS[notice.kind]}`;
  if (notice.type === 'request') return english ? `${name} wants to be your friend.` : `${name} quiere ser tu amistad en VITAMATE.`;
  if (notice.type === 'accepted') return english ? `${name} accepted your request.` : `${name} aceptó tu solicitud.`;
  return english ? `${name} invited you to a challenge.` : `${name} te invitó a un reto.`;
}

/** Aviso push. Necesita la llave APNs (cuenta de pago de Apple); sin ella, la app
 * muestra lo nuevo al abrirse. Nunca hace fallar la acción que lo originó. */
export async function notifySocial(sender: string, recipients: string[], notice: Notice): Promise<void> {
  if (!apnsConfigured()) return;
  try {
    const { data } = await requireSupabase().from('profiles').select('id,preferred_name,locale').in('id', [sender, ...recipients]);
    const name = data?.find((row) => row.id === sender)?.preferred_name ?? 'VITAMATE';
    await Promise.all(recipients.map(async (recipient) => {
      const body = noticeText(notice, name, data?.find((row) => row.id === recipient)?.locale === 'en-US');
      const devices = await notificationDevicesForUser(recipient);
      await Promise.all(devices.map(async (device) => {
        const result = await sendApplePush({ token: device.token, environment: device.environment, title: 'VITAMATE', body, path: '/social' });
        if (result.status === 410 || result.reason === 'BadDeviceToken' || result.reason === 'Unregistered') await deactivateNotificationDevice(device.id);
      }));
    }));
  } catch { /* El aviso es un extra: la solicitud, el ánimo o el reto ya quedó guardado. */ }
}
