import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { registerPushDevice, removePushDevice } from './api';
import { visit } from './navigate';

let configuredForUser: string | null = null;
let deviceToken: string | null = null;
let callToken: string | null = null;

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
    void registerPushDevice({ token: value, platform: 'ios', environment: apnsEnvironment() });
  });
  await PushNotifications.addListener('registrationError', ({ error }) => {
    configuredForUser = null;
    console.warn('APNs registration failed', error);
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const path = typeof notification.data?.path === 'string' && /^\/[a-z]/.test(notification.data.path) ? notification.data.path : '/hoy';
    visit(path);
  });
  await PushNotifications.register();
  return 'registered';
}
