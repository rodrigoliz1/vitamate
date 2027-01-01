import { Capacitor, registerPlugin } from '@capacitor/core';
import { PERMISSIONS_VERSION, type PermissionId, type PermissionState, type PermissionStates } from '../models/permissions';
import { notificationPermission } from './reminders';

interface PermissionsPlugin {
  status(): Promise<Record<string, PermissionState>>;
  ask(options: { what: PermissionId }): Promise<Record<string, PermissionState>>;
  settings(): Promise<void>;
}
const Phone = registerPlugin<PermissionsPlugin>('PhonePermissions');

const KEY = 'vitamate.permissions.version';
/** Los permisos son del teléfono, no de la cuenta: por eso no viajan con ella. */
export const permissionsSeen = (): number => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };
export const keepPermissionsSeen = () => { try { localStorage.setItem(KEY, String(PERMISSIONS_VERSION)); } catch { /* Se vuelve a ofrecer; iOS no repite lo contestado. */ } };

/** En el navegador cada función pregunta al usarse: pedir todo junto haría que se bloquee. */
export const canAskPermissions = (): boolean => Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('PhonePermissions');

export async function permissionStates(): Promise<PermissionStates> {
  const [phone, notices] = await Promise.all([Phone.status(), notificationPermission().catch(() => 'denied' as const)]);
  return { ...phone, notifications: notices === 'prompt' ? 'ask' : notices };
}
export const askPermission = (what: Exclude<PermissionId, 'notifications'>): Promise<unknown> => Phone.ask({ what });
export const openPhoneSettings = (): Promise<void> => Phone.settings();
