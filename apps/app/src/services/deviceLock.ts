import { Capacitor, registerPlugin } from '@capacitor/core';

interface DeviceLockPlugin { available(): Promise<{ available: boolean }>; verify(options: { reason: string }): Promise<{ ok: boolean }> }
const DeviceLock = registerPlugin<DeviceLockPlugin>('DeviceLock');
const native = Capacitor.getPlatform() === 'ios';

/** Hay Face ID, Touch ID o al menos un código en este iPhone. */
export const canLock = async (): Promise<boolean> => native && (await DeviceLock.available().catch(() => ({ available: false }))).available;

// Se vuelve a pedir al salir de la app o pasados cinco minutos.
let openUntil = 0;
const listeners = new Set<() => void>();
/** Avisa cuando alguna pantalla pasa el candado o la app sale a segundo plano. */
export function onLockChange(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
const tell = () => listeners.forEach((listener) => listener());
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) { openUntil = 0; tell(); } });
export const isUnlocked = (): boolean => !native || Date.now() < openUntil;
export async function unlock(reason: string): Promise<boolean> {
  if (isUnlocked()) return true;
  const { ok } = await DeviceLock.verify({ reason }).catch(() => ({ ok: false }));
  if (ok) { openUntil = Date.now() + 5 * 60_000; tell(); }
  return ok;
}
