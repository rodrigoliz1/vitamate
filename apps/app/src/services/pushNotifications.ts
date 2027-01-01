import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { nudgeOpened, registerPushDevice, removePushDevice } from './api';
import { visit } from './navigate';

let configuredForUser: string | null = null;
let deviceToken: string | null = null;
let callToken: string | null = null;

/** El teléfono que pregunta, para que la respuesta de VITACOACH lo alcance aunque la app se cierre. */
export const pushToken = (): string | undefined => deviceToken ?? undefined;
let coach: boolean | undefined;
let nudges: number | undefined;
let registeredAt = 0;
function register(token: string): Promise<unknown> {
  registeredAt = Date.now();
  return registerPushDevice({ token, platform: 'ios', environment: apnsEnvironment(), coach, nudges });
}
/** Si la persona acepta que VITACOACH le escriba cuando lleva días sin platicar. */
export function setCoachFollowUp(on: boolean): void {
  if (coach === on) return;
  coach = on;
  if (deviceToken) void register(deviceToken).catch(() => { coach = undefined; });
}
/** El ritmo de los avisos inteligentes que la persona eligió en Ajustes. */
export function setNudges(level: number): void {
  if (nudges === level) return;
  nudges = level;
  if (deviceToken) void register(deviceToken).catch(() => { nudges = undefined; });
}
// El servidor sabe así cuándo se usó la app por última vez.
if (typeof window !== 'undefined') window.addEventListener('vitamate:native-resume', () => { if (deviceToken && Date.now() - registeredAt > 6 * 3_600_000) void register(deviceToken).catch(() => undefined); });

/** El iPhone entrega otro token sólo para llamadas; no necesita permiso de notificaciones. */
export function registerCallPhone(token: string): void {
  if (callToken === token) return;
  callToken = token;
  void registerPushDevice({ token, platform: 'ios_voip', environment: apnsEnvironment() }).catch(() => { if (callToken === token) callToken = null; });
}

/** Se llama antes de cerrar sesión, mientras todavía hay permiso para pedirlo. */
export async function disableRemoteNotifications(): Promise<void> {
  configuredForUser = null;
  if (callToken) { const token = callToken; callToken = null; await removePushDevice(token).catch(() => undefined); }
  if (!deviceToken) return;
  await PushNotifications.removeAllListeners().catch(() => undefined);
  await removePushDevice(deviceToken).catch(() => undefined);
  deviceToken = null;
}

function apnsEnvironment(): 'sandbox' | 'production' {
  return import.meta.env.VITE_APNS_ENVIRONMENT === 'production' ? 'production' : 'sandbox';
}

export async function enableRemoteNotifications(userId: string): Promise<'registered' | 'unsupported'> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'ios') return 'unsupported';
  if (configuredForUser === userId) return 'registered';
  configuredForUser = userId;
  const permission = await PushNotifications.requestPermissions();
  if (permission.receive !== 'granted') {
    configuredForUser = null;
    throw new Error('Activa las notificaciones de VITAMATE en Configuración para recibir avisos del servidor.');
  }
  await PushNotifications.addListener('registration', ({ value }) => {
    deviceToken = value;
    void register(value).catch(() => undefined);
  });
  await PushNotifications.addListener('registrationError', ({ error }) => {
    configuredForUser = null;
    console.warn('APNs registration failed', error);
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const path = typeof notification.data?.path === 'string' && /^\/[a-z]/.test(notification.data.path) ? notification.data.path : '/hoy';
    if (typeof notification.data?.nudge === 'string') void nudgeOpened(notification.data.nudge).catch(() => undefined);
    visit(path);
  });
  await PushNotifications.register();
  return 'registered';
}
