import { Capacitor } from '@capacitor/core';
import { LocalNotifications, Weekday, type LocalNotificationSchema } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { isSocialPath, translate } from '@vitamate/domain';
import { amountText, isPill, pillSlots } from '../models/pills';
import type { WellnessReminder } from '../models/reminders';
import { pillBoxReady } from './pills';
import { visit } from './navigate';

/** Archivo dentro de la app de iPhone; Swift (WorkoutRemote) y la API (apns) usan el mismo. */
export const NOTICE_SOUND = 'vitamate-vita.caf';
const storedIdsKey = 'vitamate.reminder.notification-ids.v1';
let listenersReady = false;
let webTimer: number | undefined;

const weekdayMap: Record<number, Weekday> = {
  0: Weekday.Sunday,
  1: Weekday.Monday,
  2: Weekday.Tuesday,
  3: Weekday.Wednesday,
  4: Weekday.Thursday,
  5: Weekday.Friday,
  6: Weekday.Saturday,
};

export function stableNotificationId(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return 100_000 + (Math.abs(hash) % 2_000_000_000);
}

function reminderBody(reminder: WellnessReminder): string {
  const amount = amountText(reminder);
  if (amount) return [amount, reminder.details.trim()].filter(Boolean).join(' · ');
  if (reminder.details.trim()) return reminder.details.trim();
  if (reminder.kind === 'water') return 'Un vaso ahora suma a tu energía y recuperación.';
  if (reminder.kind === 'meal') return 'Registra lo que comiste para mantener tu balance semanal al día.';
  if (reminder.kind === 'workout') return 'Tu entrenamiento está programado. VITAMATE te acompaña paso a paso.';
  if (reminder.kind === 'vitacoach') return '¿Cómo vas hoy? Abre VITACOACH y cuéntame lo que necesites.';
  return 'Tienes un recordatorio de bienestar pendiente.';
}

/** Un recordatorio diario ocupa un solo lugar de los 64 que iOS conserva. */
function reminderSlots(reminder: WellnessReminder): Array<number | null> {
  return new Set(reminder.weekdays).size === 7 ? [null] : reminder.weekdays;
}

function nativeNotification(reminder: WellnessReminder, weekday: number | null, time: string): LocalNotificationSchema {
  const [hour, minute] = time.split(':').map(Number);
  return {
    id: stableNotificationId(`${reminder.id}:${weekday ?? 'daily'}:${time}`),
    title: translate(reminder.kind === 'vitacoach' ? 'VITACOACH está contigo' : reminder.title),
    body: translate(reminderBody(reminder)),
    sound: NOTICE_SOUND,
    actionTypeId: reminder.kind === 'water' ? 'VITAMATE_WATER' : 'VITAMATE_REMINDER',
    threadIdentifier: `vitamate.${reminder.kind}`,
    schedule: { on: { ...(weekday === null ? {} : { weekday: weekdayMap[weekday] }), hour, minute }, repeats: true },
    extra: { reminderId: reminder.id, time, path: '/recordatorios' },
  };
}

function navigateFromNotification(path = '/recordatorios') {
  const allowed = new Set(['/recordatorios', '/pastillero', '/nutricion', '/entrenar', '/entrenar?sesion=1', '/coach', '/hoy', '/logros', '/ajustes', '/habitos', '/calendario', '/calendario/ciclo', '/progreso', '/vitalearn', '/vitalingo']);
  const destination = allowed.has(path) || /^\/nutricion\?dia=\d{4}-\d\d-\d\d$/.test(path) || isSocialPath(path) || /^\/(?:habitos\/dejar|aprende)\/[\w-]+$/.test(path) ? path : '/recordatorios';
  visit(destination);
}

export async function initializeReminderNotifications(): Promise<void> {
  if (!Capacitor.isNativePlatform() || listenersReady) return;
  listenersReady = true;
  await LocalNotifications.registerActionTypes({
    types: [{
      id: 'VITAMATE_REMINDER',
      actions: [
        { id: 'COMPLETE', title: translate('Listo') },
        { id: 'OPEN', title: translate('Abrir VITAMATE'), foreground: true },
      ],
    }, {
      id: 'VITAMATE_WATER',
      actions: [
        { id: 'WATER', title: translate('Tomé un vaso') },
        { id: 'OPEN', title: translate('Abrir VITAMATE'), foreground: true },
      ],
    }],
  });
  await LocalNotifications.addListener('localNotificationActionPerformed', ({ actionId, notification }) => {
    const reminderId = String(notification.extra?.reminderId ?? '');
    if (actionId === 'COMPLETE' && reminderId) {
      window.dispatchEvent(new CustomEvent('vitamate:reminder-completed', { detail: { reminderId, time: notification.extra?.time as string | undefined } }));
    }
    navigateFromNotification(String(notification.extra?.path ?? '/recordatorios'));
  });
}

export async function notificationPermission(request = false): Promise<'granted' | 'denied' | 'prompt'> {
  if (Capacitor.isNativePlatform()) {
    const status = request ? await LocalNotifications.requestPermissions() : await LocalNotifications.checkPermissions();
    return status.display === 'granted' ? 'granted' : status.display === 'denied' ? 'denied' : 'prompt';
  }
  if (!('Notification' in window)) return 'denied';
  if (request && Notification.permission === 'default') await Notification.requestPermission();
  return Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'prompt';
}

function nextWebOccurrence(reminders: WellnessReminder[]): { reminder: WellnessReminder; at: number } | null {
  const now = new Date();
  let candidate: { reminder: WellnessReminder; at: number } | null = null;
  for (const reminder of reminders.filter((item) => item.enabled)) {
    for (let offset = 0; offset < 8; offset += 1) {
      const day = new Date(now);
      day.setDate(now.getDate() + offset);
      if (!reminder.weekdays.includes(day.getDay())) continue;
      for (const time of reminder.times) {
        const [hour, minute] = time.split(':').map(Number);
        day.setHours(hour, minute, 0, 0);
        if (day.getTime() <= now.getTime()) continue;
        if (!candidate || day.getTime() < candidate.at) candidate = { reminder, at: day.getTime() };
      }
    }
  }
  return candidate;
}

/** Chrome en Android sólo permite avisos desde el service worker. */
async function showWebNotification(reminder: WellnessReminder) {
  const title = translate(reminder.kind === 'vitacoach' ? 'VITACOACH está contigo' : reminder.title);
  const options = { body: translate(reminderBody(reminder)), tag: `vitamate-${reminder.id}`, icon: '/icon-192.png' };
  try {
    const worker = await navigator.serviceWorker?.getRegistration();
    if (worker) await worker.showNotification(title, options);
    else new Notification(title, options);
  } catch { /* El navegador no muestra avisos. */ }
}

function scheduleWebSession(reminders: WellnessReminder[]) {
  if (webTimer) window.clearTimeout(webTimer);
  const next = nextWebOccurrence(reminders);
  if (!next || Notification.permission !== 'granted') return;
  webTimer = window.setTimeout(() => {
    if (Date.now() >= next.at - 1_000) void showWebNotification(next.reminder);
    scheduleWebSession(reminders);
  }, Math.min(next.at - Date.now(), 2_147_000_000));
}

export async function syncReminderNotifications(all: WellnessReminder[], requestPermission = false): Promise<'granted' | 'denied' | 'prompt'> {
  // En el iPhone, los medicamentos los avisa el pastillero (PillBox.swift): insiste hasta que se contesta.
  const reminders = pillBoxReady ? all.filter((item) => !isPill(item)) : all;
  const permission = await notificationPermission(requestPermission);
  if (permission !== 'granted') return permission;
  if (!Capacitor.isNativePlatform()) {
    scheduleWebSession(reminders);
    return permission;
  }

  await initializeReminderNotifications();
  const stored = await Preferences.get({ key: storedIdsKey });
  const previousIds = stored.value ? JSON.parse(stored.value) as number[] : [];
  if (previousIds.length) await LocalNotifications.cancel({ notifications: previousIds.map((id) => ({ id })) });
  const notifications = reminders
    .filter((reminder) => reminder.enabled)
    .flatMap((reminder) => reminderSlots(reminder).flatMap((weekday) => reminder.times.map((time) => nativeNotification(reminder, weekday, time))));
  if (notifications.length) await LocalNotifications.schedule({ notifications });
  await Preferences.set({ key: storedIdsKey, value: JSON.stringify(notifications.map(({ id }) => id)) });
  return permission;
}

export function reminderSlotCount(reminders: WellnessReminder[]): number {
  return (pillBoxReady ? pillSlots(reminders) : 0) + reminders.filter((reminder) => reminder.enabled && !(pillBoxReady && isPill(reminder))).reduce((total, reminder) => total + reminderSlots(reminder).length * reminder.times.length, 0);
}
