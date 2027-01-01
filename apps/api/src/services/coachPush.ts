import { deactivateNotificationDevice, notificationDevicesForUser } from '../repositories/notificationRepository.js';
import { apnsConfigured, deadToken, sendApplePush } from './apns.js';

/** Lo que cabe en un aviso, sin los signos que dan formato en el chat. */
export function coachExcerpt(text: string): string {
  const plain = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*(?:#{1,6}|[-*•]|\d+\.)\s+/gm, '').replace(/[*_`]{1,3}/g, '').replace(/\s+/g, ' ').trim();
  return plain.length > 220 ? `${plain.slice(0, 217).replace(/\s+\S*$/, '')}…` : plain;
}

/** Un mensaje de VITACOACH en el teléfono. Con `token`, sólo en el que hizo la pregunta. La app lo calla si el chat está a la vista. */
export async function pushCoachMessage(userId: string, message: { id: string; content: string }, token?: string): Promise<void> {
  if (!apnsConfigured()) return;
  const devices = (await notificationDevicesForUser(userId)).filter((device) => !token || device.token === token);
  await Promise.all(devices.map(async (device) => {
    const result = await sendApplePush({ token: device.token, environment: device.environment, title: 'VITACOACH', body: coachExcerpt(message.content), path: '/coach', thread: 'vitamate.coach', id: `coach.${message.id}` }).catch(() => null);
    if (deadToken(result)) await deactivateNotificationDevice(device.id);
  }));
}
