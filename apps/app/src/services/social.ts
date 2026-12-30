import { isUsername, localDateKey, normalizeUsername, type CheerKind, type NewChallenge, type SocialActivityUpdate, type SocialOverview, type SocialRequestCard } from '@vitamate/domain';
import { request } from './api';

const send = <T>(method: string, path: string, body?: unknown) => request<T>(`/v1/social${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const socialApi = {
  overview: () => request<SocialOverview>(`/v1/social?today=${localDateKey()}`),
  usernameAvailable: async (username: string) => (await request<{ available: boolean }>(`/v1/social/username?value=${encodeURIComponent(username)}`)).available,
  setUsername: (username: string) => send('PUT', '/username', { username }),
  setSharing: (sharing: boolean) => send('PUT', '/sharing', { sharing }),
  setEmailNotices: (enabled: boolean) => send('PUT', '/email-notices', { enabled }),
  requestCard: (id: string) => send<SocialRequestCard>('GET', `/requests/${id}?today=${localDateKey()}`),
  publish: (activity: SocialActivityUpdate) => send('PUT', '/activity', activity),
  requestFriend: (username: string) => send<{ status: 'pending' | 'accepted' }>('POST', '/friends', { username }),
  acceptFriend: (id: string) => send('POST', `/friends/${id}/accept`),
  removeFriend: (id: string) => send('DELETE', `/friends/${id}`),
  block: (id: string, reason: 'username' | 'harassment' | 'other' | null) => send('POST', `/blocks/${id}`, { reason }),
  unblock: (id: string) => send('DELETE', `/blocks/${id}`),
  cheer: (id: string, kind: CheerKind) => send('POST', `/friends/${id}/cheers`, { kind }),
  readCheers: () => send('POST', '/cheers/read'),
  createChallenge: (challenge: NewChallenge) => send('POST', '/challenges', { ...challenge, today: localDateKey() }),
  joinChallenge: (id: string, creator?: string) => send('POST', `/challenges/${id}/join`, { today: localDateKey(), creator }),
  leaveChallenge: (id: string) => send('DELETE', `/challenges/${id}/membership`),
};

// Se elige al registrarse, pero la cuenta existe hasta confirmar el correo.
const PENDING_KEY = 'vitamate.pending-username.v1';
const sameEmail = (value: string) => value.trim().toLocaleLowerCase('es-MX');

export function savePendingUsername(email: string, username: string): void {
  window.localStorage.setItem(PENDING_KEY, JSON.stringify({ email: sameEmail(email), username }));
}
export function pendingUsername(email: string): string | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? 'null') as { email?: string; username?: string } | null;
    return saved?.email === sameEmail(email) ? saved.username ?? null : null;
  } catch { return null; }
}
export const clearPendingUsername = (): void => window.localStorage.removeItem(PENDING_KEY);

// Un enlace de invitación puede abrirse antes de iniciar sesión: se guarda y la
// solicitud sale cuando ya hay cuenta y username.
const INVITE_KEY = 'vitamate.pending-invite.v1';
const INVITE_MAX_AGE_MS = 7 * 86_400_000;
export const INVITE_EVENT = 'vitamate:invite';

export function captureInvite(url: URL): void {
  const username = normalizeUsername(url.searchParams.get('amigo') ?? '');
  if (!isUsername(username)) return;
  window.localStorage.setItem(INVITE_KEY, JSON.stringify({ username, at: Date.now() }));
  window.dispatchEvent(new Event(INVITE_EVENT));
}
export function pendingInvite(): string | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(INVITE_KEY) ?? 'null') as { username?: string; at?: number } | null;
    return saved?.username && Date.now() - (saved.at ?? 0) < INVITE_MAX_AGE_MS ? saved.username : null;
  } catch { return null; }
}
export const clearInvite = (): void => window.localStorage.removeItem(INVITE_KEY);
