import type { RunCard, SocialPerson } from '@vitamate/domain';
import type { RunRecordRow, RunSportId, SharePrivacy } from '@vitamate/domain/run';
import { request } from '../services/api';
import type { VaultRemote } from '../services/vaultStore';

export const send = <T>(method: string, path: string, body?: unknown) => request<T>(`/v1/run${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
export const runRemote: VaultRemote<RunRecordRow> = {
  pull: (since) => request(`/v1/run?since=${since}`),
  push: (epoch, records) => send('POST', '', { epoch, records }),
  erase: () => send('DELETE', ''),
};
export type FileKind = 'track' | 'photo';
export interface FileParent { kind: 'activity' | 'gear'; key: string }
export const fileRemote = {
  put: (kind: FileKind, key: string, parent: FileParent, value: unknown) => send('PUT', `/files/${kind}/${key}`, { parent, value }),
  get: (kind: FileKind, key: string) => request<{ value: unknown }>(`/v1/run/files/${kind}/${key}`).then(({ value }) => value),
  drop: (kind: FileKind, key: string) => send('DELETE', `/files/${kind}/${key}`),
};

// ---------- Lo que se comparte ----------
export type Family = 'run' | 'walk' | 'ride';
export interface SegmentRow { id: string; name: string; sport: RunSportId; family: Family; line: string; meters: number; up: number | null; audience: 'friends' | 'everyone'; mine: boolean; hidden?: boolean; author: SocialPerson | null; people?: number; best?: number | null }
export interface BoardRow { id: string; place: number; seconds: number; day: string; person: SocialPerson; mine: boolean }
export interface Board { segment: SegmentRow; rows: BoardRow[]; few: boolean; people: number; me: { id: string; place: number; seconds: number; day: string } | null; efforts: Array<{ id: string; seconds: number; day: string; activity: string }> }
export type Scope = 'me' | 'friends' | 'club' | 'all';
export interface ClubRow { id: string; name: string; about: string; city: string; family: Family | null; open: boolean; goalKm: number | null; tone: number; hidden?: boolean; people: number; role: 'owner' | 'admin' | 'member' | null; invited?: boolean }
export type ClubMember = SocialPerson & { role: 'owner' | 'admin' | 'member' | 'banned'; status: string; mine: boolean; meters: number; seconds: number; count: number; monthMeters: number };
export interface ClubEvent { id: string; name: string; at: string; meters: number | null; place: string; note: string; mine: boolean; by: SocialPerson | null; going: boolean; goers: SocialPerson[] }
export interface ClubNote { id: string; body: string; card: RunCard | null; at: string; mine: boolean; author: SocialPerson }
export interface ClubOpen { club: ClubRow; monthKm?: number; members?: ClubMember[]; events?: ClubEvent[]; notes?: ClubNote[] }
export interface LivePoint { lat: number; lon: number; at: string; line: string; meters: number; active: number; phase: 'running' | 'paused' | 'auto' }
export interface LiveRow { id: string; person: SocialPerson; sport: RunSportId; startedAt: string; updatedAt: string | null; expiresAt: string }
export interface MyLive { id: string; startedAt: string; updatedAt: string | null; expiresAt: string; people: Array<SocialPerson & { seenAt: string | null }> }

export const shareApi = {
  card: (activity: string, privacy: SharePrivacy, record?: string) => send<{ card: RunCard }>('POST', '/card', { activity, privacy, ...(record ? { record } : {}) }).then(({ card }) => card),
  count: (activity: string, day: string) => send<{ segments: Array<{ id: string; seconds: number }> }>('POST', '/count', { activity, day }),
  uncount: (activity?: string) => send('DELETE', activity ? `/count/${activity}` : '/count'),
};
export const segmentApi = {
  near: (lat: number, lon: number, km: number, family?: Family) => request<{ segments: SegmentRow[] }>(`/v1/run/segments?${new URLSearchParams({ lat: lat.toFixed(2), lon: lon.toFixed(2), km: String(km), ...(family ? { family } : {}) })}`).then(({ segments }) => segments),
  create: (segment: { id: string; name: string; sport: RunSportId; line: string; up: number | null; audience: 'friends' | 'everyone' }) => send<{ segment: SegmentRow }>('POST', '/segments', segment).then((answer) => answer.segment),
  board: (id: string, scope: Scope, since?: string, club?: string) => request<Board>(`/v1/run/segments/${id}?${new URLSearchParams({ scope, ...(since ? { since } : {}), ...(club ? { club } : {}) })}`),
  drop: (id: string) => send('DELETE', `/segments/${id}`),
};
export const clubApi = {
  list: (search = '') => request<{ mine: ClubRow[]; found: ClubRow[] }>(`/v1/run/clubs?${new URLSearchParams({ search })}`),
  save: (id: string, club: Pick<ClubRow, 'name' | 'about' | 'city' | 'family' | 'open' | 'goalKm' | 'tone'>) => send<{ club: ClubRow }>('PUT', `/clubs/${id}`, club).then((answer) => answer.club),
  open: (id: string, week: string, month: string) => request<ClubOpen>(`/v1/run/clubs/${id}?week=${week}&month=${month}`),
  drop: (id: string) => send('DELETE', `/clubs/${id}`), join: (id: string) => send('POST', `/clubs/${id}/join`, {}), leave: (id: string) => send('POST', `/clubs/${id}/leave`, {}),
  invite: (id: string, people: string[]) => send<{ sent: number }>('POST', `/clubs/${id}/invite`, { people }),
  role: (id: string, person: string, role: 'admin' | 'member' | 'banned' | null) => send('PUT', `/clubs/${id}/people/${person}`, { role }),
  event: (id: string, event: { id: string; name: string; at: string; meters: number | null; place: string; note: string }) => send('POST', `/clubs/${id}/events`, event),
  dropEvent: (id: string) => send('DELETE', `/events/${id}`), going: (id: string, on: boolean) => send('PUT', `/events/${id}/going`, { on }),
  note: (id: string, note: { id: string; body: string; card: RunCard | null }) => send('POST', `/clubs/${id}/notes`, note), dropNote: (id: string) => send('DELETE', `/notes/${id}`),
};
export const liveApi = {
  list: () => request<{ mine: MyLive | null; lives: LiveRow[] }>('/v1/run/lives'),
  start: (id: string, sport: RunSportId, hours: number, people: string[]) => send<{ id: string; people: number; key: string }>('POST', '/lives', { id, sport, hours, people }),
  people: (id: string, people: string[]) => send('PUT', `/lives/${id}/people`, { people }),
  signal: (id: string, key: string, point: LivePoint | null, done = false) => send<{ open: boolean }>('PUT', `/lives/${id}/signal`, { key, done, point }),
  open: (id: string) => request<{ live: LiveRow & { now: LivePoint | null } }>(`/v1/run/lives/${id}`).then(({ live }) => live),
  end: (id: string) => send('DELETE', `/lives/${id}`),
};
