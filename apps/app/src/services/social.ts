import { localDateKey, type CheerKind, type NewChallenge, type SocialActivityUpdate, type SocialOverview } from '@vitamate/domain';
import { request } from './api';

const send = <T>(method: string, path: string, body?: unknown) => request<T>(`/v1/social${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const socialApi = {
  overview: () => request<SocialOverview>(`/v1/social?today=${localDateKey()}`),
  usernameAvailable: async (username: string) => (await request<{ available: boolean }>(`/v1/social/username?value=${encodeURIComponent(username)}`)).available,
  setUsername: (username: string) => send('PUT', '/username', { username }),
  setSharing: (sharing: boolean) => send('PUT', '/sharing', { sharing }),
  publish: (activity: SocialActivityUpdate) => send('PUT', '/activity', activity),
  requestFriend: (username: string) => send<{ status: 'pending' | 'accepted' }>('POST', '/friends', { username }),
  acceptFriend: (id: string) => send('POST', `/friends/${id}/accept`),
  removeFriend: (id: string) => send('DELETE', `/friends/${id}`),
  block: (id: string, reason: 'username' | 'harassment' | 'other' | null) => send('POST', `/blocks/${id}`, { reason }),
  unblock: (id: string) => send('DELETE', `/blocks/${id}`),
  cheer: (id: string, kind: CheerKind) => send('POST', `/friends/${id}/cheers`, { kind }),
  readCheers: () => send('POST', '/cheers/read'),
  createChallenge: (challenge: NewChallenge) => send('POST', '/challenges', { ...challenge, today: localDateKey() }),
  joinChallenge: (id: string) => send('POST', `/challenges/${id}/join`, { today: localDateKey() }),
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
