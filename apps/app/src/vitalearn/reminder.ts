/** Recordatorio de estudio: un aviso tranquilo, sólo los días que todavía no se haya estudiado. */
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { localDateKey, translate } from '@vitamate/domain';
import { reserveLearnNotices } from '../services/engagementNotices';
import { NOTICE_SOUND, notificationPermission, stableNotificationId } from '../services/reminders';

const DAYS = 7;
const ids = () => Array.from({ length: DAYS }, (_, index) => ({ id: stableNotificationId(`vitalearn:${index}`) }));
let queue: Promise<void> = Promise.resolve();

export function syncLearnReminder(time: string, studiedToday: boolean, ask = false): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  queue = queue.then(async () => {
    await LocalNotifications.cancel({ notifications: ids() });
    reserveLearnNotices(0);
    if (!/^\d\d:\d\d$/.test(time) || await notificationPermission(ask) !== 'granted') return;
    const [hour, minute] = time.split(':').map(Number);
    const now = new Date();
    const notifications = ids().flatMap(({ id }, index) => {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index, hour, minute);
      if (at <= now || (studiedToday && localDateKey(at) === localDateKey(now))) return [];
      return [{ id, title: 'VITALEARN', body: translate('Cinco minutos para aprender algo nuevo, cuando te acomode.'), sound: NOTICE_SOUND, threadIdentifier: 'vitamate.learn', schedule: { at }, extra: { path: '/vitalearn' } }];
    });
    reserveLearnNotices(notifications.length);
    if (notifications.length) await LocalNotifications.schedule({ notifications });
  }).catch(() => undefined);
  return queue;
}
