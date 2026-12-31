/** Recordatorio de práctica: sólo los días que todavía no se haya estudiado. */
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { localDateKey, translate } from '@vitamate/domain';
import { NOTICE_SOUND, notificationPermission, stableNotificationId } from '../services/reminders';

const DAYS = 5;
const ids = () => Array.from({ length: DAYS }, (_, index) => ({ id: stableNotificationId(`vitalingo:${index}`) }));
let queue: Promise<void> = Promise.resolve();

export function syncLingoReminder(time: string, studiedToday: boolean, ask = false): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  queue = queue.then(async () => {
    await LocalNotifications.cancel({ notifications: ids() });
    if (!/^\d\d:\d\d$/.test(time) || await notificationPermission(ask) !== 'granted') return;
    const [hour, minute] = time.split(':').map(Number);
    const now = new Date();
    const notifications = ids().flatMap(({ id }, index) => {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index, hour, minute);
      if (at <= now || (studiedToday && localDateKey(at) === localDateKey(now))) return [];
      return [{ id, title: 'VitaLingo', body: translate('Pico te espera: una lección corta mantiene tu racha.'), sound: NOTICE_SOUND, threadIdentifier: 'vitamate.lingo', schedule: { at }, extra: { path: '/vitalingo' } }];
    });
    if (notifications.length) await LocalNotifications.schedule({ notifications });
  }).catch(() => undefined);
  return queue;
}
