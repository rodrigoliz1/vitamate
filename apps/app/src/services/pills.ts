import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { PillPlan } from '../models/pills';

/** Lo que se contestó desde una notificación, con la app abierta o cerrada. */
export interface PillAnswer { id: string; owner: string; kind: 'dose' | 'water'; reminder: string; time: string; day: string; outcome: 'completed' | 'skipped'; at: string }
const PillBox = registerPlugin<{
  publish(options: { plan: string }): Promise<void>; pending(): Promise<{ items: PillAnswer[] }>; done(options: { ids: string[] }): Promise<void>; coach(options: { open: boolean }): Promise<void>;
  addListener(event: 'pills', listener: () => void): Promise<PluginListenerHandle>;
}>('PillBox');
export const pillBoxReady = Capacitor.getPlatform() === 'ios';

let sent = '';
/** Entrega el pastillero al iPhone; sin plan, lo vacía. Sólo cuando algo cambió. */
/** El permiso recién se dio: lo que iOS rechazó antes se programa ahora. */
export const pillsAllowed = (): void => { window.dispatchEvent(new Event('vitamate:pills-allowed')); };
export async function publishPills(plan: PillPlan | null): Promise<void> {
  if (!pillBoxReady) return;
  const next = plan ? JSON.stringify(plan) : '-';
  if (next === sent) return;
  sent = next;
  await PillBox.publish({ plan: plan ? next : '' }).catch(() => { sent = ''; });
}
/** La siguiente entrega va aunque nada haya cambiado. */
export const resendPills = (): void => { sent = ''; };
export const pendingAnswers = async (): Promise<PillAnswer[]> => pillBoxReady ? (await PillBox.pending().catch(() => ({ items: [] }))).items : [];
export const forgetAnswers = (ids: string[]): void => { if (ids.length) void PillBox.done({ ids }).catch(() => undefined); };
export const onPillAnswer = (listener: () => void): Promise<PluginListenerHandle> | null => pillBoxReady ? PillBox.addListener('pills', listener) : null;
/** Con el chat de VITACOACH a la vista, su respuesta no se avisa aparte. */
export const coachOnScreen = (open: boolean): void => { if (pillBoxReady) void PillBox.coach({ open }).catch(() => undefined); };
