import type { RunSummary } from './analyze.js';
import { validSpot } from './geo.js';
import { BLOCKS, type RunWorkout } from './workout.js';
import { RUN_DISTANCES, type RunDistanceId, type RunEffort } from './records.js';
import { CUES, type RunCues, type RunMetric } from './live.js';
import type { PrivacyZone, SharePrivacy } from './privacy.js';
import { SHARE_PRIVACY } from './privacy.js';
import { isRunSport, type RunSportId } from './sports.js';
import type { RunSource } from './track.js';

/** Lo que VITARUN guarda. Todo es privado: cifrado en el servidor y fuera de la copia general de la cuenta. */
export type RunType = 'easy' | 'long' | 'intervals' | 'tempo' | 'race' | 'recovery';
export const RUN_TYPES: Record<RunType, string> = { easy: 'Suave', long: 'Larga', intervals: 'Intervalos', tempo: 'Ritmo', race: 'Carrera', recovery: 'Recuperación' };
export const RUN_FEELS = ['Muy mal', 'Mal', 'Normal', 'Bien', 'Excelente'] as const;
export interface RunActivity {
  id: string; at: string; sport: RunSportId; source: RunSource; title: string;
  summary: RunSummary; clean: boolean; efforts: RunEffort[];
  /** Dibujo para las listas. El recorrido completo vive aparte. */
  shape: string[]; hasTrack: boolean;
  about?: string; note?: string; photos?: string[]; feel?: number; effort?: number; type?: RunType; tags?: string[];
  gear?: string; route?: string; workout?: string; plan?: string; goal?: { kind: 'distance' | 'time' | 'pace'; value: number; met: boolean } | null;
  /** Su identificador en Apple Health, para no contarla dos veces. */
  healthId?: string; segments?: Array<{ id: string; seconds: number }>; post?: string; /** Autorizó que cuente en clubes, retos y segmentos. */ counted?: boolean;
}
export interface RunRoute { id: string; name: string; at: string; line: string; meters: number; /** Desnivel, sólo si el archivo o la actividad lo traían. */ up?: number | null; stops: string; sport: RunSportId; surface?: 'street' | 'dirt' | 'track' | 'mixed'; how: 'walk' | 'draw' | 'file' | 'activity'; loop: boolean; favorite?: boolean; note?: string }
export type GearKind = 'shoes' | 'bike' | 'other';
export interface RunGear { id: string; kind: GearKind; brand: string; model: string; since: string; startMeters: number; remindMeters?: number; photo?: string; retired?: boolean; main?: boolean; note?: string }
export type GoalMeasure = 'distance' | 'time' | 'sessions' | 'climb' | 'days' | 'route' | 'race';
export interface RunGoal { id: string; measure: GoalMeasure; target: number; period: 'week' | 'month' | 'year' | 'custom'; from?: string; to?: string; family?: 'run' | 'walk' | 'ride'; route?: string; event?: string; paused?: boolean; at: string }
export interface RunEvent { id: string; name: string; day: string; place?: string; meters: number; targetSeconds?: number; status: 'idea' | 'registered' | 'done' | 'skipped'; resultSeconds?: number; activity?: string; note?: string }
export interface PlanSession { id: string; day: string; type: RunType | 'rest' | 'walk'; name: string; meters?: number; seconds?: number; workout?: RunWorkout['groups']; tip?: string; done?: string; skipped?: boolean }
export type PlanGoal = 'start' | 'first' | '5k' | '10k' | 'half' | 'marathon' | 'endurance' | 'pace';
export interface RunPlan { id: string; goal: PlanGoal; at: string; race?: string; days: number[]; weekly: number; sessions: PlanSession[]; log: Array<{ at: string; what: string }>; paused?: boolean }
export interface OwnRecord { id: RunDistanceId; seconds: number; at: string; event: string }
export interface SavedSegment { id: string; name: string; sport: RunSportId; line: string; meters: number; up?: number | null; mine: boolean; favorite?: boolean; best?: number }
export interface RunSettings {
  sport: RunSportId; autoPause: boolean; voice: boolean; cues: RunCues; share: SharePrivacy; split: number;
  /** Contar mis actividades en clubes, retos y clasificaciones. Apagado hasta que lo pida. */
  count: boolean; coach: boolean; health: boolean; lockScreen: boolean; maxHr?: number; lastGear?: string; bigNumbers?: boolean;
}
export const RUN_SETTINGS: RunSettings = { sport: 'run', autoPause: true, voice: true, cues: CUES, share: SHARE_PRIVACY, split: 1_000, count: false, coach: false, health: false, lockScreen: true };

export interface RunValues { activity: RunActivity; route: RunRoute; gear: RunGear; goal: RunGoal; event: RunEvent; plan: RunPlan; workout: RunWorkout; record: OwnRecord; zone: PrivacyZone; segment: SavedSegment; settings: RunSettings }
export type RunKind = keyof RunValues;
export const RUN_KINDS: RunKind[] = ['activity', 'route', 'gear', 'goal', 'event', 'plan', 'workout', 'record', 'zone', 'segment', 'settings'];
export type RunRecordRow<K extends RunKind = RunKind> = { [Kind in K]: { kind: Kind; key: string; at: string; value: RunValues[Kind] | null } }[K];

// ---------- Validación: lo usan el teléfono y el servidor ----------

const DAY = /^\d{4}-\d{2}-\d{2}$/, ID = /^[\w-]{1,64}$/;
type Box = Record<string, unknown>;
const box = (value: unknown): Box | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Box : null;
const text = (value: unknown, most: number): string => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, most) : '';
const num = (value: unknown, low: number, high: number): number | undefined => typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high ? value : undefined;
const orNull = (value: unknown, low: number, high: number): number | null => num(value, low, high) ?? null;
const pick = <T extends string>(value: unknown, from: readonly T[]): T | undefined => from.includes(value as T) ? value as T : undefined;
const id = (value: unknown): string | undefined => typeof value === 'string' && ID.test(value) ? value : undefined;
const day = (value: unknown): string | undefined => typeof value === 'string' && DAY.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;
const stamp = (value: unknown): string | undefined => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined;
const line = (value: unknown, most: number): string | undefined => typeof value === 'string' && value.length >= 2 && value.length <= most && /^[?-~]+$/.test(value) ? value : undefined;
const list = <T>(value: unknown, most: number, each: (item: unknown) => T | undefined): T[] => Array.isArray(value) ? value.slice(0, most).flatMap((item) => { const clean = each(item); return clean === undefined ? [] : [clean]; }) : [];
const tidy = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== '')) as T;
const KM = 1_000;

const summary = (value: unknown): RunSummary | null => {
  const v = box(value); if (!v) return null;
  const meters = num(v.meters, 0, 2_000 * KM), elapsed = num(v.elapsed, 0, 7 * 86_400), active = num(v.active, 0, 7 * 86_400);
  if (meters === undefined || elapsed === undefined || active === undefined) return null;
  return { meters, elapsed, active, moving: num(v.moving, 0, 7 * 86_400) ?? active, paused: num(v.paused, 0, 7 * 86_400) ?? 0, pace: orNull(v.pace, 1, 36_000), speed: num(v.speed, 0, 60) ?? 0, maxSpeed: orNull(v.maxSpeed, 0, 60), bestPace: orNull(v.bestPace, 1, 36_000), up: orNull(v.up, 0, 30_000), down: orNull(v.down, 0, 30_000), altMax: orNull(v.altMax, -500, 9_000), altMin: orNull(v.altMin, -500, 9_000), hr: orNull(v.hr, 20, 260), hrMax: orNull(v.hrMax, 20, 260), cad: orNull(v.cad, 0, 300), pow: orNull(v.pow, 0, 3_000), kcal: orNull(v.kcal, 0, 30_000), gapMeters: num(v.gapMeters, 0, 2_000 * KM) ?? 0, variation: orNull(v.variation, 0, 1_000) };
};
const groups = (value: unknown): RunWorkout['groups'] => list(value, 20, (item) => {
  const group = box(item); if (!group) return undefined;
  const blocks = list(group.blocks, 12, (raw) => {
    const block = box(raw), kind = pick(block?.kind, Object.keys(BLOCKS) as Array<keyof typeof BLOCKS>), by = pick(block?.by, ['time', 'distance', 'open'] as const);
    if (!block || !kind || !by) return undefined;
    const amount = by === 'open' ? 0 : num(block.amount, 5, by === 'time' ? 6 * 3_600 : 100 * KM), pace = Array.isArray(block.pace) ? [num(block.pace[0], 120, 1_800), num(block.pace[1], 120, 1_800)] : null;
    return amount === undefined ? undefined : { kind, by, amount, ...(pace?.[0] && pace[1] ? { pace: [Math.min(pace[0], pace[1]), Math.max(pace[0], pace[1])] as [number, number] } : {}) };
  });
  return blocks.length ? { times: Math.round(num(group.times, 1, 50) ?? 1), blocks } : undefined;
});
const METRICS: RunMetric[] = ['time', 'distance', 'pace', 'split', 'hr'];
const SOURCES: RunSource[] = ['phone', 'watch', 'health', 'file', 'manual'];
const DISTANCES = RUN_DISTANCES.map(({ id: name }) => name);

const CLEAN: { [K in RunKind]: (v: Box, key: string) => RunValues[K] | null } = {
  activity: (v, key) => {
    const at = stamp(v.at), total = summary(v.summary), source = pick(v.source, SOURCES);
    if (!at || !total || !source || !isRunSport(v.sport)) return null;
    const goal = box(v.goal), kind = pick(goal?.kind, ['distance', 'time', 'pace'] as const), value = num(goal?.value, 1, 1e6);
    return tidy<RunActivity>({ id: key, at, sport: v.sport, source, title: text(v.title, 80) || 'Actividad', summary: total, clean: v.clean === true, efforts: list(v.efforts, 9, (item) => { const e = box(item), name = pick(e?.id, DISTANCES), seconds = num(e?.seconds, 1, 1e6), from = num(e?.from, 0, 2e6); return name && seconds && from !== undefined ? { id: name, seconds, from } : undefined; }),
      shape: list(v.shape, 20, (item) => line(item, 4_000)), hasTrack: v.hasTrack === true, about: text(v.about, 1_000) || undefined, note: text(v.note, 2_000) || undefined, photos: v.photos ? list(v.photos, 4, (item) => text(item, 300) || undefined) : undefined, feel: num(v.feel, 1, 5), effort: num(v.effort, 1, 10), type: pick(v.type, Object.keys(RUN_TYPES) as RunType[]), tags: v.tags ? list(v.tags, 8, (item) => text(item, 24) || undefined) : undefined,
      gear: id(v.gear), route: id(v.route), workout: text(v.workout, 80) || undefined, plan: id(v.plan), goal: kind && value ? { kind, value, met: goal!.met === true } : undefined, healthId: id(v.healthId), segments: v.segments ? list(v.segments, 60, (item) => { const s = box(item), name = id(s?.id), seconds = num(s?.seconds, 1, 1e6); return name && seconds ? { id: name, seconds } : undefined; }) : undefined, post: id(v.post), counted: v.counted === true ? true : undefined });
  },
  route: (v, key) => { const shape = line(v.line, 60_000), at = stamp(v.at), meters = num(v.meters, 1, 2_000 * KM); return shape && at && meters && isRunSport(v.sport) ? tidy<RunRoute>({ id: key, name: text(v.name, 80) || 'Ruta', at, line: shape, meters, up: v.up === null ? null : num(v.up, 0, 30_000), stops: line(v.stops, 6_000) ?? '', sport: v.sport, surface: pick(v.surface, ['street', 'dirt', 'track', 'mixed'] as const), how: pick(v.how, ['walk', 'draw', 'file', 'activity'] as const) ?? 'draw', loop: v.loop === true, favorite: v.favorite === true ? true : undefined, note: text(v.note, 500) || undefined }) : null; },
  gear: (v, key) => { const kind = pick(v.kind, ['shoes', 'bike', 'other'] as const), since = day(v.since); return kind && since && (text(v.brand, 40) || text(v.model, 60)) ? tidy<RunGear>({ id: key, kind, brand: text(v.brand, 40), model: text(v.model, 60), since, startMeters: num(v.startMeters, 0, 1e8) ?? 0, remindMeters: num(v.remindMeters, 10 * KM, 1e8), photo: text(v.photo, 300) || undefined, retired: v.retired === true ? true : undefined, main: v.main === true ? true : undefined, note: text(v.note, 300) || undefined }) : null; },
  goal: (v, key) => { const measure = pick(v.measure, ['distance', 'time', 'sessions', 'climb', 'days', 'route', 'race'] as const), period = pick(v.period, ['week', 'month', 'year', 'custom'] as const), target = num(v.target, 1, 1e8), at = stamp(v.at); return measure && period && target && at && (period !== 'custom' || (day(v.from) && day(v.to) && day(v.from)! < day(v.to)!)) ? tidy<RunGoal>({ id: key, measure, target, period, from: day(v.from), to: day(v.to), family: pick(v.family, ['run', 'walk', 'ride'] as const), route: id(v.route), event: id(v.event), paused: v.paused === true ? true : undefined, at }) : null; },
  event: (v, key) => { const when = day(v.day), meters = num(v.meters, 100, 1_000 * KM), name = text(v.name, 80); return when && meters && name ? tidy<RunEvent>({ id: key, name, day: when, place: text(v.place, 120) || undefined, meters, targetSeconds: num(v.targetSeconds, 10, 1e6), status: pick(v.status, ['idea', 'registered', 'done', 'skipped'] as const) ?? 'idea', resultSeconds: num(v.resultSeconds, 10, 1e6), activity: id(v.activity), note: text(v.note, 500) || undefined }) : null; },
  plan: (v, key) => {
    const goal = pick(v.goal, ['start', 'first', '5k', '10k', 'half', 'marathon', 'endurance', 'pace'] as const), at = stamp(v.at);
    if (!goal || !at) return null;
    const sessions = list(v.sessions, 200, (item): PlanSession | undefined => { const s = box(item), when = day(s?.day), name = id(s?.id), type = pick(s?.type, [...Object.keys(RUN_TYPES), 'rest', 'walk'] as Array<PlanSession['type']>); return s && when && name && type ? tidy<PlanSession>({ id: name, day: when, type, name: text(s.name, 80), meters: num(s.meters, 100, 100 * KM), seconds: num(s.seconds, 60, 10 * 3_600), workout: s.workout ? groups(s.workout) : undefined, tip: text(s.tip, 300) || undefined, done: id(s.done), skipped: s.skipped === true ? true : undefined }) : undefined; });
    return tidy<RunPlan>({ id: key, goal, at, race: day(v.race), days: list(v.days, 7, (item) => num(item, 0, 6)), weekly: num(v.weekly, 0, 300 * KM) ?? 0, sessions, log: list(v.log, 40, (item) => { const entry = box(item), when = stamp(entry?.at); return entry && when ? { at: when, what: text(entry.what, 200) } : undefined; }), paused: v.paused === true ? true : undefined });
  },
  workout: (v, key) => { const blocks = groups(v.groups); return blocks.length ? { id: key, name: text(v.name, 80) || 'Entrenamiento', groups: blocks, ...(isRunSport(v.sport) ? { sport: v.sport } : {}) } : null; },
  record: (v, key) => { const name = pick(v.id, DISTANCES), seconds = num(v.seconds, 20, 1e6), at = day(typeof v.at === 'string' ? v.at.slice(0, 10) : v.at); return name && name === key.split('-')[0] && seconds && at && seconds >= RUN_DISTANCES.find((item) => item.id === name)!.best ? { id: name, seconds, at, event: text(v.event, 80) } : null; },
  zone: (v, key) => { const spot = { lat: num(v.lat, -90, 90), lon: num(v.lon, -180, 180) }, radius = num(v.radius, 100, 1_600); return validSpot(spot) && radius ? { id: key, name: text(v.name, 40) || 'Zona', ...spot, radius } : null; },
  segment: (v, key) => { const shape = line(v.line, 20_000), meters = num(v.meters, 100, 60 * KM); return shape && meters && isRunSport(v.sport) ? tidy<SavedSegment>({ id: key, name: text(v.name, 60) || 'Segmento', sport: v.sport, line: shape, meters, up: v.up === null ? null : num(v.up, 0, 10_000), mine: v.mine === true, favorite: v.favorite === true ? true : undefined, best: num(v.best, 1, 1e6) }) : null; },
  settings: (v) => {
    const cues = box(v.cues) ?? {}, share = box(v.share) ?? {}, on = (value: unknown, usual: boolean) => typeof value === 'boolean' ? value : usual;
    return tidy<RunSettings>({ sport: isRunSport(v.sport) ? v.sport : 'run', autoPause: on(v.autoPause, true), voice: on(v.voice, true), split: num(v.split, 100, 100 * KM) ?? 1_000, count: v.count === true, coach: v.coach === true, health: v.health === true, lockScreen: on(v.lockScreen, true), maxHr: num(v.maxHr, 100, 230), lastGear: id(v.lastGear), bigNumbers: v.bigNumbers === true ? true : undefined,
      cues: { every: num(cues.every, 0, 100 * KM) ?? CUES.every, seconds: num(cues.seconds, 0, 7_200) ?? 0, say: cues.say ? list(cues.say, 5, (item) => pick(item, METRICS)) : CUES.say, laps: on(cues.laps, true), goal: on(cues.goal, true), blocks: on(cues.blocks, true), route: on(cues.route, true), gps: on(cues.gps, true), segments: on(cues.segments, false) },
      share: { hideMap: share.hideMap === true, hideStart: num(share.hideStart, 0, 2_000) ?? 200, hideEnd: num(share.hideEnd, 0, 2_000) ?? 200, hideBody: on(share.hideBody, true) } });
  },
};
/** Devuelve el registro limpio, o nulo si no se reconoce. */
export function cleanRunRecord<K extends RunKind>(kind: K, key: string, value: unknown): RunValues[K] | null { const v = box(value); return v && ID.test(key) ? CLEAN[kind](v, key) : null; }
