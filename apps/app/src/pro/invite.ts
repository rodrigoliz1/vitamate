/** La invitación espera en el teléfono mientras la persona crea su cuenta. No trae datos de nadie: es una llave de un solo uso. */
const KEY = 'vitamate.pro-invite.v1';
const KEEP_MS = 7 * 86_400_000;
export type PendingInvite = { token: string } | { code: string };
export const PRO_INVITE_EVENT = 'vitamate:pro-invite';

export function readInvite(params: URLSearchParams): PendingInvite | null {
  const token = params.get('invitacion') ?? '', code = (params.get('codigo') ?? '').toLowerCase();
  return /^[\w-]{20,60}$/.test(token) ? { token } : /^[a-z0-9]{6,12}$/.test(code) ? { code } : null;
}
export function keepInvite(invite: PendingInvite): void {
  try { window.localStorage.setItem(KEY, JSON.stringify({ invite, at: Date.now() })); } catch { /* Sin espacio: se abre ahora mismo. */ }
  window.dispatchEvent(new Event(PRO_INVITE_EVENT));
}
export function pendingProInvite(): PendingInvite | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { invite: PendingInvite; at: number } | null;
    return saved && Date.now() - saved.at < KEEP_MS ? saved.invite : null;
  } catch { return null; }
}
export function clearProInvite(): void { window.localStorage.removeItem(KEY); window.dispatchEvent(new Event(PRO_INVITE_EVENT)); }
