/** Actividades, rutas y lo demás de VITARUN en este teléfono. Se guarda aquí primero y después se copia, cifrado, a la cuenta. */
import { useEffect, useSyncExternalStore } from 'react';
import { analyzeRun, bestEfforts, cleanRunRecord, drawable, isPackedTrack, packLine, packTrack, RUN_SETTINGS, RUN_SPORTS, unpackTrack, type PackedTrack, type RecordSource, type RunActivity, type RunAnalysis, type RunEvent, type RunGear, type RunGoal, type RunKind, type RunPlan, type RunRecord, type RunRecordRow, type RunRoute, type RunSettings, type RunSource, type RunSportId, type RunTrack, type RunValues, type RunWorkout, type PrivacyZone, type SavedSegment, type Spot } from '@vitamate/domain/run';
import { cycleDisk } from '../cycle/disk';
import { keepLocal } from '../services/keep';
import { VaultStore, type VaultRow, type VaultSpec, type VaultState } from '../services/vaultStore';
import { FileBox } from './files';
import { runRemote } from './remote';

export interface RunRecords {
  /** De la más reciente a la más vieja. */
  activities: RunActivity[]; routes: RunRoute[]; gear: RunGear[]; goals: RunGoal[]; events: RunEvent[]; plans: RunPlan[]; workouts: RunWorkout[];
  /** Marcas de carreras oficiales que la persona anotó. */
  manual: RunRecord[]; manualKeys: Map<RunRecord, string>; zones: PrivacyZone[]; segments: SavedSegment[]; settings: RunSettings; /** Borradas. */ gone: Set<string>;
}
const collect = (rows: Iterable<VaultRow>): RunRecords => {
  const by: { [K in RunKind]: Array<RunValues[K]> } = { activity: [], route: [], gear: [], goal: [], event: [], plan: [], workout: [], record: [], zone: [], segment: [], settings: [] };
  const gone = new Set<string>(), manual: RunRecord[] = [], manualKeys = new Map<RunRecord, string>();
  for (const { kind, key, value } of rows as Iterable<RunRecordRow>) {
    if (!value) { if (kind === 'activity') gone.add(key); continue; }
    if (kind === 'record') { const own = value as RunValues['record'], record: RunRecord = { id: own.id, value: own.seconds, at: own.at, event: own.event, activity: null, proof: 'manual' }; manual.push(record); manualKeys.set(record, key); continue; }
    (by[kind] as unknown[]).push(value);
  }
  const named = <T extends { name: string }>(list: T[]) => list.sort((a, b) => a.name.localeCompare(b.name));
  return {
    activities: by.activity.sort((a, b) => b.at.localeCompare(a.at)), routes: by.route.sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || b.at.localeCompare(a.at)), gear: by.gear.sort((a, b) => Number(Boolean(a.retired)) - Number(Boolean(b.retired)) || b.since.localeCompare(a.since)),
    goals: by.goal.sort((a, b) => a.at.localeCompare(b.at)), events: by.event.sort((a, b) => a.day.localeCompare(b.day)), plans: by.plan.sort((a, b) => b.at.localeCompare(a.at)), workouts: named(by.workout), manual, manualKeys, zones: named(by.zone), segments: named(by.segment), settings: by.settings[0] ?? RUN_SETTINGS, gone,
  };
};
const SPEC: VaultSpec<RunRecords> = { clean: (kind, key, value) => cleanRunRecord(kind as RunKind, key, value), collect, erased: 'RUN_ERASED', unavailable: 'RUN_UNAVAILABLE' };
type State = VaultState<RunRecords>;
const EMPTY: State = { loaded: false, unreadable: false, records: collect([]), sync: 'idle', pending: 0 };

let owner = '', store: VaultStore<RunRecordRow, RunRecords> | null = null, files: FileBox | null = null, state = EMPTY, timer = 0;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const signed = () => owner !== 'local';
/** Con esto la app sabe, sin abrir nada, que esta cuenta ya usa VITARUN. */
const USED = 'vitamate.run.used';
export const runUsed = (user: string): boolean => { try { return window.localStorage.getItem(USED) === user; } catch { return false; } };

const wake = () => { if (!document.hidden) void syncRun(); };
export function openRun(userId: string | null): void {
  const user = userId ?? 'local';
  if (user === owner) return;
  store?.close();
  owner = user; files = new FileBox(user);
  const mine = store = new VaultStore<RunRecordRow, RunRecords>(SPEC, cycleDisk(`run-${user}`), runRemote);
  state = mine.getState();
  mine.subscribe(() => {
    if (store !== mine) return;
    state = mine.getState(); tell();
    if (state.pending && signed()) { window.clearTimeout(timer); timer = window.setTimeout(() => void syncRun(), 1_500); }
  });
  tell(); wake();
  for (const name of ['online', 'vitamate:native-resume']) { window.removeEventListener(name, wake); window.addEventListener(name, wake); }
  document.removeEventListener('visibilitychange', wake); document.addEventListener('visibilitychange', wake);
}
/** Primero los registros y luego los archivos: el servidor no acepta un recorrido sin su actividad. */
export async function syncRun(): Promise<void> {
  const mine = store, box = files;
  if (!mine || !box) return;
  await mine.load();
  if (signed()) { await mine.sync(); if (mine.getState().sync === 'saved') await box.sync((kind, key) => kind === 'activity' ? mine.getState().records.activities.some(({ id }) => id === key) : mine.getState().records.gear.some(({ id }) => id === key)); }
}
export function useRun(userId: string | null): State {
  useEffect(() => { openRun(userId); }, [userId]);
  const now = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => state);
  return owner === (userId ?? 'local') ? now : EMPTY;
}
export const runState = (): State => state;
export const onRun = (listener: () => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** Espera a que se lea lo guardado. */
export async function runReady(userId: string | null): Promise<RunRecords | null> { openRun(userId); await store?.load(); return state.loaded ? state.records : null; }

type Change = { [K in RunKind]: { kind: K; key: string; value: RunValues[K] | null } }[RunKind];
export const save = (...changes: Change[]): Promise<void> => { keepLocal(USED, owner); return store?.put(changes) ?? Promise.resolve(); };
export const setRun = (change: Partial<RunSettings>): void => { void save({ kind: 'settings', key: 'me', value: { ...state.records.settings, ...change } }); };

/** Salir de la cuenta: lo de este teléfono se quita si ya está completo en el servidor. */
export async function forgetRun(user: string): Promise<void> {
  if (owner !== user) openRun(user);
  const mine = store, box = files;
  owner = ''; store = null; files = null; state = EMPTY; window.clearTimeout(timer); tell();
  if (!mine || !box) return;
  await mine.load();
  const complete = mine.getState().sync === 'saved' && !mine.getState().pending && await box.idle();
  await mine.forget();
  if (complete) { await box.clear(); try { window.localStorage.removeItem(USED); } catch { /* sin almacenamiento */ } }
}
/** Borra todo lo de VITARUN, aquí y en la cuenta. */
export async function eraseRun(): Promise<void> { opened.clear(); await files?.clear(); await store?.erase(); }
export const erasePending = (): boolean => Boolean(store?.erasePending) && signed();

/** Lo que hace falta de una actividad para buscar récords. */
export const asSource = (run: RunActivity): RecordSource => ({ id: run.id, at: run.at, sport: run.sport, clean: run.clean, meters: run.summary.meters, active: run.summary.active, up: run.summary.up, pace: run.summary.pace, efforts: run.efforts });

// ---------- Recorridos ----------

interface Opened { track: RunTrack; analysis: RunAnalysis }
const opened = new Map<string, Opened>();
const keepOpen = (id: string, value: Opened) => { opened.delete(id); opened.set(id, value); if (opened.size > 6) opened.delete(opened.keys().next().value!); };
/** Nulo si esta actividad no tiene recorrido. Lanza un error si está en la cuenta y no hay conexión. */
export async function openTrack(run: RunActivity, weightKg?: number): Promise<Opened | null> {
  if (!run.hasTrack) return null;
  const known = opened.get(run.id);
  if (known) { keepOpen(run.id, known); return known; }
  const packed = await files!.read('track', run.id);
  if (!isPackedTrack(packed)) throw new Error('El recorrido de esta actividad no se pudo abrir.');
  const track = unpackTrack(packed), value = { track, analysis: analyzeRun(track, run.sport, weightKg) };
  keepOpen(run.id, value);
  return value;
}

export interface NewRun { id?: string; at: string; sport: RunSportId; source: RunSource; title: string; track: RunTrack; packed?: PackedTrack; weightKg?: number; simulated?: boolean; /** Distancia que marcó la máquina. */ typedMeters?: number; more?: Partial<RunActivity> }
/** Calcula y guarda. Repetirlo con el mismo identificador no crea otra. */
export async function addRun(input: NewRun): Promise<RunActivity> {
  const id = input.id ?? crypto.randomUUID(), packed = input.packed ?? packTrack(input.track), analysis = analyzeRun(input.track, input.sport, input.weightKg);
  const summary = { ...analysis.summary }, gps = RUN_SPORTS[input.sport].gps;
  if (input.typedMeters) { summary.meters = input.typedMeters; summary.pace = summary.active > 0 ? summary.active / input.typedMeters * 1_000 : null; summary.speed = summary.active > 0 ? input.typedMeters / summary.active : 0; summary.bestPace = null; summary.variation = null; }
  const clean = analysis.clean && !input.simulated && !input.typedMeters;
  const run: RunActivity = { id, at: input.at, sport: input.sport, source: input.source, title: input.title, summary, clean, efforts: clean && gps ? bestEfforts(analysis.points, input.sport) : [], shape: gps ? shapeOf(analysis) : [], hasTrack: input.track.samples.length > 1, ...input.more };
  // Primero el recorrido: si algo falla a la mitad, no queda una actividad vacía.
  if (run.hasTrack) { await files!.write('track', id, { kind: 'activity', key: id }, packed); keepOpen(id, { track: input.track, analysis }); }
  await save({ kind: 'activity', key: id, value: run });
  return run;
}
const shapeOf = ({ points }: RunAnalysis): string[] => {
  const parts: Spot[][] = [[]];
  for (const { lat, lon, cut } of points) { if (lat === undefined) continue; if (cut && parts.at(-1)!.length) parts.push([]); parts.at(-1)!.push({ lat, lon: lon! }); }
  const real = parts.filter((part) => part.length > 1).sort((a, b) => b.length - a.length).slice(0, 12);
  return real.map((part) => packLine(drawable(part, Math.max(8, Math.round(160 / real.length)))));
};
export const edit = (run: RunActivity, change: Partial<RunActivity>): void => { void save({ kind: 'activity', key: run.id, value: { ...run, ...change } }); };
export async function dropRun(run: RunActivity): Promise<void> {
  await save({ kind: 'activity', key: run.id, value: null });
  opened.delete(run.id);
  await files!.drop([...(run.hasTrack ? [['track', run.id] as const] : []), ...(run.photos ?? []).map((photo) => ['photo', photo] as const)]);
}
export async function addPhoto(parent: { kind: 'activity' | 'gear'; key: string }, image: string): Promise<string> { const key = crypto.randomUUID(); await files!.write('photo', key, parent, image); return key; }
export const readRunPhoto = async (key: string): Promise<string | null> => { const value = await files?.read('photo', key).catch(() => null); return typeof value === 'string' && value.startsWith('data:image/jpeg;base64,') ? value : null; };
export const dropPhoto = (key: string): Promise<void> => files!.drop([['photo', key]]);
