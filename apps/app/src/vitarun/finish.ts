/** Lo que pasa después de grabar: guardar, copiar a Salud, traer lo del reloj y contar en lo compartido. */
import { matchPlan, newRecords, RUN_SPORTS, sameRun, dayOf, type RunActivity, type RunRecord, type RunSample, type RunSportId, type RunTrack } from '@vitamate/domain/run';
import { addRun, asSource, edit, runReady, runState, save, syncRun, type NewRun } from './data';
import { usualTitle } from './format';
import { onPhone, VitaRun } from './native';
import { shareApi } from './remote';
import { clearLive, finished, liveState } from './session';
import { endLive, stopFollowing } from './sharing';

/** Récords que trajo esta actividad, para celebrarlos una vez. */
export const recordsIn = (run: RunActivity): Array<RunRecord & { previous: number | null }> => { const { activities, manual } = runState().records; return newRecords(asSource(run), activities.filter(({ id }) => id !== run.id).map(asSource), manual); };

/** Guarda la actividad en curso. Si se interrumpe, repetirlo no la duplica. */
export async function saveLive(userId: string | null, weightKg?: number, typedMeters?: number): Promise<RunActivity> {
  const { run } = liveState();
  if (!run) throw new Error('No hay actividad por guardar.');
  const records = await runReady(userId);
  if (!records) throw new Error('No pudimos abrir tus actividades. La grabación sigue guardada; inténtalo de nuevo.');
  const { meta, config, view } = run, { track, packed, simulated } = await finished();
  const goal = config.goal, met = goal ? goal.kind === 'distance' ? (typedMeters ?? view.meters) >= goal.value : goal.kind === 'time' ? view.active >= goal.value : view.average !== null && view.average <= goal.value : false;
  const made = await addRun({ id: run.id, at: new Date(run.at).toISOString(), sport: config.sport, source: 'phone', title: meta.title || usualTitle(config.sport, run.at), track, packed, simulated, weightKg, typedMeters, more: { ...(meta.gear ? { gear: meta.gear } : {}), ...(meta.route ? { route: meta.route } : {}), ...(meta.workout ? { workout: meta.workout } : {}), ...(meta.plan ? { plan: meta.plan } : {}), ...(goal ? { goal: { kind: goal.kind, value: goal.value, met } } : {}) } });
  if (meta.live) void endLive(meta.live).catch(() => undefined);
  stopFollowing();
  await clearLive();
  markPlan(made, meta.plan, meta.session);
  if (records.settings.health) void toHealth(made, track, Boolean(typedMeters)).catch(() => undefined);
  return made;
}
export async function discardLive(): Promise<void> { const live = liveState().run?.meta.live; if (live) void endLive(live).catch(() => undefined); stopFollowing(); await clearLive(); }

/** Marca en el plan la sesión que se cumplió. */
function markPlan(run: RunActivity, planId?: string, session?: string): void {
  const plan = runState().records.plans.find((item) => planId ? item.id === planId : !item.paused);
  if (!plan) return;
  const next = session ? { ...plan, sessions: plan.sessions.map((item) => item.id === session ? { ...item, done: run.id, skipped: undefined } : item) } : matchPlan(plan, [run]);
  if (JSON.stringify(next.sessions) !== JSON.stringify(plan.sessions)) void save({ kind: 'plan', key: plan.id, value: next });
}

// ---------- Apple Health ----------

export async function toHealth(run: RunActivity, track: RunTrack, typed = false): Promise<void> {
  if (!onPhone || run.healthId || run.source !== 'phone') return;
  const gps = RUN_SPORTS[run.sport].gps, every = Math.max(1, Math.ceil(track.samples.length / 20_000));
  const { id } = await VitaRun.healthSave({ data: JSON.stringify({ id: run.id, at: Date.parse(run.at), seconds: track.end, meters: run.summary.meters, activity: RUN_SPORTS[run.sport].activity, indoor: !gps, typed, pauses: track.pauses, laps: track.laps,
    spots: gps ? track.samples.filter(({ lat }, index) => lat !== undefined && index % every === 0).map(({ t, lat, lon, acc, alt, spd, dir }) => ({ t, lat, lon, acc, alt, spd, dir })) : [], beats: track.samples.flatMap(({ t, hr }, index) => hr && index % 5 === 0 ? [{ t, v: hr }] : []) }) });
  const now = runState().records.activities.find((item) => item.id === run.id);
  if (id && now) edit(now, { healthId: id });
}

// ---------- Apple Watch ----------

interface FromWatch { id: string; at: number; sport: RunSportId; end: number; active: number; meters: number; samples: RunSample[]; beats: Array<[number, number]>; pauses: RunTrack['pauses']; laps: number[]; healthId?: string; owner?: string }
/** Junta el pulso con las posiciones; en interiores no hay posiciones y el pulso va solo. */
export function withBeats(samples: RunSample[], beats: Array<[number, number]>): RunSample[] {
  if (!beats.length) return samples;
  if (!samples.length) return beats.map(([t, hr]) => ({ t, hr }));
  let next = 0;
  return samples.map((sample) => { while (next + 1 < beats.length && Math.abs(beats[next + 1]![0] - sample.t) <= Math.abs(beats[next]![0] - sample.t)) next += 1; const [t, hr] = beats[next]!; return sample.hr || Math.abs(t - sample.t) > 10 ? sample : { ...sample, hr }; });
}
let importing = false;
/** Lo grabado sólo con el reloj. Cada una se borra de la sala de espera cuando ya quedó guardada aquí. */
export async function importWatch(userId: string | null, weightKg?: number): Promise<RunActivity[]> {
  if (!onPhone || importing) return [];
  importing = true;
  const added: RunActivity[] = [];
  try {
    const { items } = await VitaRun.watchRuns();
    if (!items.length || !await runReady(userId)) return added;
    for (const text of items) {
      const item = JSON.parse(text) as FromWatch;
      if (item.owner && item.owner !== (userId ?? 'local')) continue;
      const { activities, gone } = runState().records, at = new Date(item.at).toISOString(), info = RUN_SPORTS[item.sport];
      if (!gone.has(item.id) && !activities.some(({ id }) => id === item.id) && !sameRun(activities, { at, seconds: item.end, family: info.family, healthId: item.healthId })) {
        const track: RunTrack = { samples: withBeats(item.samples, item.beats), pauses: item.pauses, laps: item.laps, end: item.end }, located = track.samples.some(({ lat }) => lat !== undefined);
        added.push(await addRun({ id: item.id, at, sport: item.sport, source: 'watch', title: usualTitle(item.sport, item.at), track, weightKg, ...(!located && item.meters > 0 ? { typedMeters: item.meters } : {}), more: item.healthId ? { healthId: item.healthId } : {} }));
        markPlan(added.at(-1)!);
      }
      await VitaRun.watchDone({ id: item.id });
    }
  } finally { importing = false; }
  return added;
}

// ---------- Archivos y otras apps ----------

/** Guarda lo importado si no estaba ya. Devuelve la que ya existía cuando es la misma salida. */
export async function bring(input: NewRun): Promise<{ run: RunActivity; fresh: boolean }> {
  const { activities } = runState().records, known = sameRun(activities, { at: input.at, seconds: input.track.end, family: RUN_SPORTS[input.sport].family, healthId: input.more?.healthId });
  return known ? { run: known, fresh: false } : { run: await addRun(input), fresh: true };
}

// ---------- Contar en clubes, retos y segmentos ----------

export async function countRun(run: RunActivity): Promise<Array<{ id: string; seconds: number }>> {
  await syncRun();
  const { segments } = await shareApi.count(run.id, dayOf(run.at));
  const now = runState().records.activities.find((item) => item.id === run.id);
  if (now) edit(now, { counted: true, segments });
  return segments;
}
export async function uncountRun(run: RunActivity): Promise<void> { await shareApi.uncount(run.id); edit(run, { counted: undefined, segments: undefined }); }
const tried = new Set<string>();
/** Con la autorización encendida, cuenta lo reciente que falte. Lo que no califica se intenta una sola vez. */
export async function countRecent(): Promise<void> {
  const { records, sync, pending } = runState();
  if (!records.settings.count || sync !== 'saved' || pending || navigator.onLine === false) return;
  const since = Date.now() - 7 * 86_400_000;
  for (const run of records.activities.filter(({ at, counted, clean, source, id }) => !counted && clean && (source === 'phone' || source === 'watch') && Date.parse(at) > since && !tried.has(id)).slice(0, 3)) { tried.add(run.id); await countRun(run).catch(() => undefined); }
}
