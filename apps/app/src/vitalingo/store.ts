/** El estudio de idiomas vive primero en este dispositivo y después se copia a la cuenta. */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { localDateKey, uiLanguage } from '@vitamate/domain';
import { DEFAULT_LINGO_PROFILE, type LingoEvent, type LingoProfile, type LingoProgress } from '@vitamate/domain/lingo';
import { request } from '../services/api';
import { LingoBook } from './book';
import { phoneDisk } from './disk';
import { syncLingoReminder } from './reminder';

export interface BoardRow { username: string; xp: number; total: number; tier: number; me: boolean }
export const lingoApi = {
  pull: (since: number) => request<{ events: LingoEvent[]; cursor: number; more: boolean; profile: LingoProfile | null }>(`/v1/lingo?since=${since}&edition=2`),
  push: (events: LingoEvent[]) => request<{ accepted: string[]; rejected: string[] }>('/v1/lingo/events', { method: 'POST', body: JSON.stringify({ events }) }),
  profile: (profile: LingoProfile) => request('/v1/lingo/profile', { method: 'PUT', body: JSON.stringify(profile) }),
  board: (day: string) => request<{ rows: BoardRow[] }>(`/v1/lingo/board?day=${day}`),
  erase: () => request('/v1/lingo', { method: 'DELETE' }),
};

const fresh = (): LingoProfile => ({ ...DEFAULT_LINGO_PROFILE, course: uiLanguage() === 'en' ? 'en-es' : 'es-en' });
const book = new LingoBook(phoneDisk, lingoApi, { getItem: (key) => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value), removeItem: (key) => localStorage.removeItem(key) }, fresh);
if (typeof window !== 'undefined') { window.addEventListener('pagehide', () => book.flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) book.flush(); }); }
const studied = () => book.view(localDateKey()).days.has(localDateKey());

export const syncLingo = (): Promise<void> => book.sync();
export const lingoActions = {
  record(event: Omit<LingoEvent, 'id' | 'at' | 'day'>): LingoEvent {
    const now = new Date();
    const full: LingoEvent = { ...event, id: crypto.randomUUID(), at: now.toISOString(), day: localDateKey(now) };
    book.record(full);
    if (full.done) void syncLingoReminder(book.profile.reminder, true);
    return full;
  },
  /** El avance en este instante, con lo que se acaba de registrar. */
  now: (): LingoProgress => book.view(localDateKey()),
  profile(changes: Partial<LingoProfile>) {
    book.change(changes);
    // El permiso de avisos se pide sólo cuando la persona elige una hora.
    if (changes.reminder !== undefined) void syncLingoReminder(changes.reminder, studied(), true);
  },
  erase: () => book.erase(),
};

export interface LingoState { progress: LingoProgress; profile: LingoProfile; today: string }
export function useLingo(userId: string | null): LingoState {
  book.open(userId ?? 'local');
  const tick = useSyncExternalStore(book.subscribe, () => book.version);
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    void syncLingo().then(() => syncLingoReminder(book.profile.reminder, studied()));
    // Las vidas se recargan solas: cada minuto se vuelve a mirar, sin releer el historial.
    const timer = window.setInterval(() => setMinute((value) => value + 1), 60_000);
    const again = () => { if (!document.hidden) void syncLingo(); };
    window.addEventListener('online', again); document.addEventListener('visibilitychange', again);
    return () => { window.clearInterval(timer); window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again); };
  }, [userId]);
  return useMemo(() => {
    const today = localDateKey();
    return { progress: book.view(today), profile: book.profile, today };
  }, [tick, minute, userId]);
}
