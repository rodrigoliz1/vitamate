/**
 * Lo estudiado vive primero en este dispositivo y después se copia a la cuenta.
 * El progreso se calcula de la lista de sucesos, así que unir dos copias no tiene conflictos.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { DEFAULT_LEARN_PROFILE, library, localDateKey, parseCourse, progressOf, validateCourse, type Course, type Exercise, type LearnEvent, type LearnProfile, type Library, type Progress } from '@vitamate/domain';
import { COURSES } from '@vitamate/domain/learn-content';
import { request } from '../services/api';
import { syncLearnReminder } from './reminder';

export interface Certificate { code: string; day: string; score: number; version: number }
export interface BoardRow { username: string; xp: number; total: number; tier: number; me: boolean }
export const learnApi = {
  pull: (since: number) => request<{ events: LearnEvent[]; cursor: number; more: boolean; profile: LearnProfile | null }>(`/v1/learn?since=${since}`),
  push: (events: LearnEvent[]) => request<{ accepted: string[]; rejected: string[] }>('/v1/learn/events', { method: 'POST', body: JSON.stringify({ events }) }),
  profile: (profile: LearnProfile) => request('/v1/learn/profile', { method: 'PUT', body: JSON.stringify(profile) }),
  content: () => request<{ courses: Array<{ course: string; version: number; status: string; source: string }> }>('/v1/learn/content'),
  board: (day: string) => request<{ rows: BoardRow[] }>(`/v1/learn/board?day=${day}`),
  certificate: (course: string) => request<Certificate>('/v1/learn/certificates', { method: 'POST', body: JSON.stringify({ course }) }),
  erase: () => request('/v1/learn', { method: 'DELETE' }),
  tutor: (lesson: string, mode: string, question: string) => request<{ reply: string }>('/v1/learn/tutor', { method: 'POST', body: JSON.stringify({ lesson, mode, question }) }),
  practice: (lesson: string) => request<{ exercises: Exercise[] }>('/v1/learn/practice', { method: 'POST', body: JSON.stringify({ lesson }) }),
};

/** Lección a medias: lo respondido hasta ahora, para seguir donde iba. */
export interface Draft { step: number; answers: Array<{ x: string; r: LearnEvent['answers'][number]['r'] }>; seconds: number }
interface Saved { events: LearnEvent[]; pending: string[]; cursor: number; profile: LearnProfile; profilePending: boolean; drafts: Record<string, Draft>; published: Array<{ course: string; version: number; status: string; source: string }> }
const empty = (): Saved => ({ events: [], pending: [], cursor: 0, profile: DEFAULT_LEARN_PROFILE, profilePending: false, drafts: {}, published: [] });
const keyOf = (user: string) => `vitamate.learn.v1.${user}`;

let user = '';
let data: Saved = empty();
type Sync = 'idle' | 'syncing' | 'offline';
let online = 'idle' as Sync;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version += 1; for (const listener of listeners) listener(); };
function write() { try { localStorage.setItem(keyOf(user), JSON.stringify(data)); } catch { /* Sin espacio: queda en memoria y en la cuenta. */ } emit(); }
function open(next: string) {
  if (next === user) return;
  user = next; data = empty(); online = 'idle';
  try { data = { ...empty(), ...JSON.parse(localStorage.getItem(keyOf(next)) ?? '{}') as Partial<Saved> }; } catch { /* Copia ilegible: se vuelve a traer de la cuenta. */ }
  data.profile = { ...DEFAULT_LEARN_PROFILE, ...data.profile };
  emit();
}

let running: Promise<void> | null = null;
export function syncLearn(): Promise<void> {
  if (!user || user === 'local') return Promise.resolve();
  running ??= (async () => {
    const owner = user;
    online = 'syncing'; emit();
    try {
      if (data.pending.length) {
        const waiting = data.events.filter((event) => data.pending.includes(event.id)).slice(0, 50);
        const { accepted, rejected } = await learnApi.push(waiting);
        if (owner !== user) return;
        const done = new Set([...accepted, ...rejected]);
        data.pending = data.pending.filter((id) => !done.has(id));
        write();
      }
      if (data.profilePending) { await learnApi.profile(data.profile); if (owner !== user) return; data.profilePending = false; write(); }
      for (let more = true; more;) {
        const page = await learnApi.pull(data.cursor);
        if (owner !== user) return;
        const known = new Set(data.events.map((event) => event.id));
        data.events.push(...page.events.filter((event) => !known.has(event.id)));
        data.cursor = page.cursor; more = page.more;
        if (page.profile && page.profile.updatedAt > data.profile.updatedAt) data.profile = { ...DEFAULT_LEARN_PROFILE, ...page.profile };
        write();
      }
      data.published = (await learnApi.content()).courses;
      online = 'idle'; write();
    } catch { online = 'offline'; emit(); }
  })().finally(() => { running = null; });
  return running;
}

export const learnActions = {
  record(event: Omit<LearnEvent, 'id' | 'at' | 'day'>): LearnEvent {
    const now = new Date();
    const full = { ...event, id: crypto.randomUUID(), at: now.toISOString(), day: localDateKey(now) } as LearnEvent;
    data.events = [...data.events, full]; data.pending = [...data.pending, full.id];
    delete data.drafts[event.ref];
    write(); void syncLearn();
    void syncLearnReminder(data.profile.reminder, true);
    return full;
  },
  profile(changes: Partial<LearnProfile>) {
    data.profile = { ...data.profile, ...changes, updatedAt: new Date().toISOString() }; data.profilePending = true; write(); void syncLearn();
    // El permiso de avisos se pide sólo cuando la persona elige una hora.
    if (changes.reminder !== undefined) void syncLearnReminder(changes.reminder, data.events.some((event) => event.day === localDateKey()), true);
  },
  draft(key: string, draft: Draft | null) { if (draft) data.drafts[key] = draft; else delete data.drafts[key]; write(); },
  async erase() {
    if (user !== 'local') await learnApi.erase();
    data = { ...empty(), published: data.published }; write();
  },
  export: () => JSON.stringify({ exportedAt: new Date().toISOString(), profile: data.profile, events: data.events }, null, 2),
};

/** El contenido incluido, más lo que se haya publicado o corregido desde entonces. */
function coursesWith(published: Saved['published']): Course[] {
  const courses = new Map(COURSES.map((course) => [course.id, course]));
  for (const row of published) {
    if (row.status === 'unpublished') { courses.delete(row.course); continue; }
    const course = { ...parseCourse(row.source), status: row.status as Course['status'] };
    if (course.id === row.course && !validateCourse(course).length) courses.set(course.id, course);
  }
  return [...courses.values()];
}

export interface LearnState { lib: Library; progress: Progress; profile: LearnProfile; events: LearnEvent[]; drafts: Record<string, Draft>; pending: number; online: Sync; today: string }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useLearn(userId: string | null): LearnState {
  open(userId ?? 'local');
  const tick = useSyncExternalStore(subscribe, () => version);
  useEffect(() => {
    void syncLearn().then(() => syncLearnReminder(data.profile.reminder, data.events.some((event) => event.day === localDateKey())));
    const again = () => { if (!document.hidden) void syncLearn(); };
    window.addEventListener('online', again); document.addEventListener('visibilitychange', again);
    return () => { window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again); };
  }, [userId]);
  const lib = useMemo(() => library(coursesWith(data.published)), [user, data.published]);
  const progress = useMemo(() => progressOf(lib, data.events), [lib, data.events]);
  return useMemo(() => ({ lib, progress, profile: data.profile, events: data.events, drafts: data.drafts, pending: data.pending.length, online, today: localDateKey() }), [tick, lib, progress]);
}
