import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { localDateKey, NOTICE_LIMIT, planNotices, routineFor, translate } from '@vitamate/domain';
import { activeWorkoutRepository } from '../data/activeWorkoutRepository';
import type { VitamateSnapshot } from '../data/localRepository';
import { NOTICE_SOUND, notificationPermission, reminderSlotCount, stableNotificationId } from './reminders';

const storedIdsKey = 'vitamate.engagement.notification-ids.v1';
let queue: Promise<void> = Promise.resolve();
let withCoach = false;
let reserved = 0;
let learning = 0;
export const reserveLearnNotices = (count: number): void => { learning = count; };
/** Lugares que ya ocupan los avisos de VITACYCLE: iOS guarda 64 entre todos. */
export const reserveNotices = (count: number): void => { reserved = count; };
/** Sólo quien tiene VITACOACH recibe el aviso de su resumen semanal. */
export const setCoachNotices = (on: boolean): void => { withCoach = on; };

async function replaceNotices(snapshot: VitamateSnapshot | null): Promise<void> {
  const stored = await Preferences.get({ key: storedIdsKey });
  const previousIds = stored.value ? JSON.parse(stored.value) as number[] : [];
  if (previousIds.length) await LocalNotifications.cancel({ notifications: previousIds.map((id) => ({ id })) });
  const notices = snapshot?.profile && await notificationPermission() === 'granted'
    ? planNotices({ ...snapshot, profile: snapshot.profile }, routineFor(snapshot.profile), new Date(), Math.max(0, NOTICE_LIMIT - reminderSlotCount(snapshot.reminders) - reserved - learning), withCoach)
    : [];
  const training = activeWorkoutRepository.isOpen();
  const notifications = notices.filter((notice) => !(training && notice.kind === 'training' && localDateKey(notice.at) === localDateKey())).map((notice) => ({
    id: stableNotificationId(`engagement:${notice.key}`),
    title: translate(notice.title),
    body: translate(notice.body),
    sound: NOTICE_SOUND,
    threadIdentifier: `vitamate.${notice.kind}`,
    schedule: { at: notice.at },
    extra: { path: notice.path },
  }));
  // Se anotan antes de programar: si algo falla a medias, la siguiente vuelta los limpia.
  await Preferences.set({ key: storedIdsKey, value: JSON.stringify(notifications.map(({ id }) => id)) });
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}

/** Reemplaza todos los avisos de seguimiento; `null` los retira (sin sesión). */
export function syncEngagementNotices(snapshot: VitamateSnapshot | null): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  // Sin sesión también se retira el recordatorio de estudio.
  if (!snapshot) void import('../vitalearn/reminder').then((learn) => learn.syncLearnReminder('', false));
  queue = queue.then(() => replaceNotices(snapshot)).catch(() => undefined);
  return queue;
}
