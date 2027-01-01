/** El estudio de idiomas vive primero en este dispositivo y después se copia a la cuenta. */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { localDateKey, uiLanguage } from '@vitamate/domain';
import { DEFAULT_LINGO_PROFILE, lingoProgress, type LingoEvent, type LingoProfile, type LingoProgress } from '@vitamate/domain/lingo';
import { request } from '../services/api';
import { syncLingoReminder } from './reminder';

export interface BoardRow { username: string; xp: number; total: number; tier: number; me: boolean }
export const lingoApi = {
  pull: (since: number) => request<{ events: LingoEvent[]; cursor: number; more: boolean; profile: LingoProfile | null }>(`/v1/lingo?since=${since}`),
  push: (events: LingoEvent[]) => request<{ accepted: string[]; rejected: string[] }>('/v1/lingo/events', { method: 'POST', body: JSON.stringify({ events }) }),
  profile: (profile: LingoProfile) => request('/v1/lingo/profile', { method: 'PUT', body: JSON.stringify(profile) }),
  board: (day: string) => request<{ rows: BoardRow[] }>(`/v1/lingo/board?day=${day}`),
  erase: () => request('/v1/lingo', { method: 'DELETE' }),
};

interface Saved { events: LingoEvent[]; pending: string[]; cursor: number; profile: LingoProfile; profilePending: boolean }
const fresh = (): LingoProfile => ({ ...DEFAULT_LINGO_PROFILE, course: uiLanguage() === 'en' ? 'en-es' : 'es-en' });
const empty = (): Saved => ({ events: [], pending: [], cursor: 0, profile: fresh(), profilePending: false });
const keyOf = (user: string) => `vitamate.lingo.v1.${user}`;

let user = '';
let data: Saved = empty();
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version += 1; for (const listener of listeners) listener(); };
let saving = 0;
function flush() {
  if (!saving) return;
  window.clearTimeout(saving); saving = 0;
  try { localStorage.setItem(keyOf(user), JSON.stringify(data)); } catch { /* Sin espacio: queda en memoria y en la cuenta. */ }
}
/** La pantalla responde primero; a la memoria del teléfono pasa un instante después o al salir de la app. */
function write() { saving ||= window.setTimeout(flush, 500); emit(); }
if (typeof window !== 'undefined') { window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }); }
function open(next: string) {
  if (next === user) return;
  flush();
  user = next; data = empty();
  try { data = { ...empty(), ...JSON.parse(localStorage.getItem(keyOf(next)) ?? '{}') as Partial<Saved> }; } catch { /* Copia ilegible: se vuelve a traer de la cuenta. */ }
  data.profile = { ...fresh(), ...data.profile };
  emit();
}

let running: Promise<void> | null = null;
export function syncLingo(): Promise<void> {
  if (!user || user === 'local') return Promise.resolve();
  running ??= (async () => {
    const owner = user;
    try {
      while (data.pending.length) {
        const waiting = data.events.filter((event) => data.pending.includes(event.id)).slice(0, 50);
        const { accepted, rejected } = await lingoApi.push(waiting);
        if (owner !== user) return;
        const done = new Set([...accepted, ...rejected]);
        if (!done.size) break;
        data.pending = data.pending.filter((id) => !done.has(id));
        write();
      }
      if (data.profilePending) { await lingoApi.profile(data.profile); if (owner !== user) return; data.profilePending = false; write(); }
      for (let more = true; more;) {
        const page = await lingoApi.pull(data.cursor);
        if (owner !== user) return;
        const known = new Set(data.events.map((event) => event.id));
        data.events = [...data.events, ...page.events.filter((event) => !known.has(event.id))];
        data.cursor = page.cursor; more = page.more;
        if (page.profile && page.profile.updatedAt > data.profile.updatedAt) data.profile = { ...fresh(), ...page.profile };
        write();
      }
    } catch { /* Sin conexión: se reintenta al volver. */ }
  })().finally(() => { running = null; });
  return running;
}

export const lingoActions = {
  record(event: Omit<LingoEvent, 'id' | 'at' | 'day'>): LingoEvent {
    const now = new Date();
    const full: LingoEvent = { ...event, id: crypto.randomUUID(), at: now.toISOString(), day: localDateKey(now) };
    data.events = [...data.events, full]; data.pending = [...data.pending, full.id];
    write(); void syncLingo();
    if (full.done) void syncLingoReminder(data.profile.reminder, true);
    return full;
  },
  profile(changes: Partial<LingoProfile>) {
    data.profile = { ...data.profile, ...changes, updatedAt: new Date().toISOString() }; data.profilePending = true; write(); void syncLingo();
    // El permiso de avisos se pide sólo cuando la persona elige una hora.
    if (changes.reminder !== undefined) void syncLingoReminder(changes.reminder, data.events.some((event) => event.day === localDateKey()), true);
  },
  async erase() {
    if (user !== 'local') await lingoApi.erase();
    data = empty(); write();
  },
};

export interface LingoState { progress: LingoProgress; profile: LingoProfile; events: LingoEvent[]; today: string }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useLingo(userId: string | null): LingoState {
  open(userId ?? 'local');
  const tick = useSyncExternalStore(subscribe, () => version);
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    void syncLingo().then(() => syncLingoReminder(data.profile.reminder, data.events.some((event) => event.day === localDateKey())));
    // Las vidas se recargan solas: se vuelve a calcular cada minuto.
    const timer = window.setInterval(() => setMinute((value) => value + 1), 60_000);
    const again = () => { if (!document.hidden) void syncLingo(); };
    window.addEventListener('online', again); document.addEventListener('visibilitychange', again);
    return () => { window.clearInterval(timer); window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again); };
  }, [userId]);
  return useMemo(() => {
    const today = localDateKey();
    return { progress: lingoProgress(data.events, today), profile: data.profile, events: data.events, today };
  }, [tick, minute, userId]);
}
