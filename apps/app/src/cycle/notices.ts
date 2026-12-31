import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import type { CycleNotice } from '@vitamate/domain';
import { reserveNotices } from '../services/engagementNotices';
import { NOTICE_SOUND, notificationPermission, stableNotificationId } from '../services/reminders';

const storedIdsKey = 'vitamate.cycle.notification-ids.v1';
let queue: Promise<void> = Promise.resolve();

async function replace(notices: CycleNotice[]): Promise<void> {
  const stored = await Preferences.get({ key: storedIdsKey });
  const previous = stored.value ? JSON.parse(stored.value) as number[] : [];
  if (previous.length) await LocalNotifications.cancel({ notifications: previous.map((id) => ({ id })) });
  const allowed = notices.length > 0 && await notificationPermission() === 'granted';
  // Los identificadores no dicen de qué trata el aviso, ni aquí ni en el sistema.
  const notifications = (allowed ? notices : []).map((notice) => {
    const [hour, minute] = (notice.repeat?.time ?? '0:0').split(':').map(Number);
    return {
      id: stableNotificationId(`cycle:${notice.key}`), title: notice.title, body: notice.body, sound: NOTICE_SOUND, threadIdentifier: 'vitamate.personal', extra: { path: notice.path },
      schedule: notice.repeat ? { on: { ...(notice.repeat.weekday === null ? {} : { weekday: notice.repeat.weekday + 1 }), hour, minute }, repeats: true } : { at: notice.at! },
    };
  });
  reserveNotices(notifications.length);
  await Preferences.set({ key: storedIdsKey, value: JSON.stringify(notifications.map(({ id }) => id)) });
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}
export function syncCycleNotices(notices: CycleNotice[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  queue = queue.then(() => replace(notices)).catch(() => undefined);
  return queue;
}
