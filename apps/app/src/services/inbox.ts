import { keepLocal } from './keep';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { noticePath, noticeText, replyTarget, translate, uiLocale, type SocialNotice } from '@vitamate/domain';
import { apiUrl } from './api';
import { networkApi } from './network';
import { forgetOutbox } from '../social/outbox';
import { notificationPermission } from './reminders';

interface PhoneNotice { id: string; title: string; body: string; path: string; thread: string; chat?: string; temporary?: boolean }
interface SocialInboxPlugin {
  status(): Promise<{ configured: boolean; backgroundRefresh: boolean }>;
  configure(options: { url: string; token: string }): Promise<void>;
  allowReply(options: { user: string; id: string; secret: string; reply: string; send: string; hint: string; failed: string }): Promise<void>;
  clear(): Promise<void>;
  post(options: { notices: PhoneNotice[] }): Promise<void>;
  setBadge(options: { count: number; clearThread?: string }): Promise<void>;
}
const SocialInbox = registerPlugin<SocialInboxPlugin>('SocialInbox');
const native = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
const OWNER_KEY = 'vitamate.social-inbox.owner.v1';
export const NOTICE_EVENT = 'vitamate:social-notice';

/** Deja al teléfono listo para revisar la bandeja cuando la app no está abierta. */
export async function setUpInbox(userId: string, isCurrent: () => boolean): Promise<void> {
  if (!native) return;
  const owner = `${userId}:${uiLocale()}`;
  const { configured } = await SocialInbox.status();
  if (configured && window.localStorage.getItem(OWNER_KEY) === owner) return;
  const token = await networkApi.inboxKey(uiLocale() === 'en-US');
  // Si la sesión cambió mientras respondía, esa llave ya no es de este teléfono.
  if (!isCurrent()) return;
  await SocialInbox.configure({ url: apiUrl('/v1/social/inbox'), token });
  keepLocal(OWNER_KEY, owner);
}

/** Para contestar desde la notificación, iOS cierra el mensaje con la misma llave. Se guarda en el llavero y se borra al salir de la cuenta. */
export async function allowReply(user: string, { id, private: secret }: { id: string; private: string }): Promise<void> {
  if (native) await SocialInbox.allowReply({ user, id, secret, reply: translate('Responder'), send: translate('Enviar'), hint: translate('Mensaje'), failed: translate('No se envió:') }).catch(() => undefined);
}

/** Antes de cerrar sesión: ningún teléfono conserva llaves de esa cuenta. */
export async function closeInbox(): Promise<void> {
  await Promise.race([networkApi.revokeInboxes().catch(() => undefined), new Promise((resolve) => { window.setTimeout(resolve, 3_000); })]);
  await clearInbox();
}

/** Al cerrar sesión, este teléfono deja de recibir avisos de esa cuenta. */
export async function clearInbox(): Promise<void> {
  window.localStorage.removeItem(OWNER_KEY);
  forgetOutbox(true);
  if (native) await SocialInbox.clear().catch(() => undefined);
}

export async function noticeStatus(): Promise<{ allowed: boolean; background: boolean }> {
  if (!native) return { allowed: true, background: true };
  const [permission, { backgroundRefresh }] = await Promise.all([notificationPermission(), SocialInbox.status()]);
  return { allowed: permission === 'granted', background: backgroundRefresh };
}

/** Con la app abierta: notificación de iOS si hay permiso; si no, un aviso dentro de la app. */
export async function showNotices(notices: SocialNotice[]): Promise<void> {
  const here = window.location.pathname;
  // Nadie necesita que le avisen del chat que está leyendo.
  const fresh = notices.filter((notice) => noticePath(notice) !== here || document.hidden);
  if (!fresh.length) return;
  if (native && await notificationPermission() === 'granted') {
    const english = uiLocale() === 'en-US';
    await SocialInbox.post({ notices: fresh.map((notice) => ({ id: notice.id, title: notice.actor.name, body: noticeText(notice, english), path: noticePath(notice), thread: notice.kind === 'message' ? `chat.${notice.actor.id}` : `social.${notice.kind}`, ...replyTarget(notice) })) });
    return;
  }
  window.dispatchEvent(new CustomEvent(NOTICE_EVENT, { detail: fresh[fresh.length - 1] }));
}

export function setBadge(count: number, readChat?: string): void {
  if (native) void SocialInbox.setBadge({ count, ...(readChat ? { clearThread: `chat.${readChat}` } : {}) }).catch(() => undefined);
}
