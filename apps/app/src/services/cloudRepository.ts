import { normalizeVitamateSnapshot, type VitamateSnapshot } from '../data/localRepository';
import { fingerprint, mergeSnapshots, snapshotBase, type SnapshotBase } from '../data/mergeSnapshot';
import { supabase } from './supabase';

interface RemoteProfileData {
  appSnapshot?: Omit<Partial<VitamateSnapshot>, 'schemaVersion'> & { schemaVersion?: number };
  snapshotUpdatedAt?: string;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SCHEMAS = [3, 4, 5, 6];
const baseKey = 'vitamate.snapshot.base.v1';
const historyKey = 'vitamate.snapshot.history.v1';

function read<T extends { owner: string }>(key: string, owner: string): T | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? 'null') as T | null;
    return value?.owner === owner ? value : null;
  } catch { return null; }
}
function write(key: string, value: unknown) { try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* Sin espacio: la próxima vez se compara completo. */ } }

/**
 * Lo último en común con la nube, en memoria. El almacenamiento lo comparten todas
 * las pestañas: leer de ahí la base de otra haría pasar una copia vieja por nueva.
 */
let shared: SnapshotBase | null = (() => { try { return JSON.parse(window.localStorage.getItem(baseKey) ?? 'null') as SnapshotBase | null; } catch { return null; } })();
let sharedText = shared ? JSON.stringify(shared) : null;
const baseOf = (userId: string) => (shared?.owner === userId ? shared : null);
/** Se llama siempre después de guardar la copia: si la app se cierra en medio, se vuelve a comparar y no se pierde nada. */
export function keepBase(userId: string, snapshot?: VitamateSnapshot): void {
  if (snapshot) { shared = snapshotBase(userId, snapshot); sharedText = JSON.stringify(shared); }
  if (!sharedText || shared?.owner !== userId) return;
  try { if (window.localStorage.getItem(baseKey) !== sharedText) window.localStorage.setItem(baseKey, sharedText); } catch { /* Sin espacio: la próxima vez se compara completo. */ }
}

/** ¿Hay algo aquí que la nube todavía no tiene? */
export function hasPendingChanges(userId: string, snapshot: VitamateSnapshot): boolean {
  return Boolean(snapshot.profile) && baseOf(userId)?.at !== snapshot.cloudUpdatedAt;
}
export function forgetCloudBase() { shared = null; sharedText = null; window.localStorage.removeItem(baseKey); window.localStorage.removeItem(historyKey); }

const TABLES = { personalFoods: 'personal_foods', meals: 'meal_entries', weightEntries: 'weight_entries', sleepEntries: 'sleep_entries', healthDocuments: 'health_documents', workoutSessions: 'workout_sessions' } as const;
type Table = keyof typeof TABLES;
interface History { owner: string; rows: Record<Table, Record<string, string>> }

/** Las tablas del historial reciben sólo lo que cambió desde la última vez, y pierden lo que se borró. */
export async function syncHistory(userId: string, snapshot: VitamateSnapshot) {
  if (!supabase) return;
  const known = read<History>(historyKey, userId)?.rows;
  const rows = {} as History['rows'];
  const changed = { ...snapshot } as VitamateSnapshot;
  for (const name of Object.keys(TABLES) as Table[]) {
    const list = (snapshot[name] as Array<{ id: string }>).filter(({ id }) => uuidPattern.test(id));
    rows[name] = Object.fromEntries(list.map((item) => [item.id, fingerprint(item)]));
    const gone = Object.keys(known?.[name] ?? {}).filter((id) => !(id in rows[name]));
    for (let index = 0; index < gone.length; index += 100) {
      const { error } = await supabase.from(TABLES[name]).delete().eq('user_id', userId).in('id', gone.slice(index, index + 100));
      if (error) throw error;
    }
    (changed as unknown as Record<string, unknown>)[name] = list.filter((item) => known?.[name]?.[item.id] !== rows[name][item.id]);
  }
  await persistNormalizedHistory(userId, changed);
  write(historyKey, { owner: userId, rows } satisfies History);
}

async function persistNormalizedHistory(userId: string, snapshot: VitamateSnapshot) {
  if (!supabase) return;
  const personalFoods = snapshot.personalFoods.filter((food) => uuidPattern.test(food.id)).map((food) => ({
    id: food.id, user_id: userId, name: food.name, serving_label: food.servingLabel, serving_quantity: 1,
    calories: food.calories, protein_g: food.proteinG, carbohydrates_g: food.carbohydratesG, fat_g: food.fatG,
    fiber_g: food.fiberG, updated_at: food.updatedAt, created_at: food.createdAt,
  }));
  if (personalFoods.length) { const { error } = await supabase.from('personal_foods').upsert(personalFoods); if (error) throw error; }

  const meals = snapshot.meals.filter((meal) => uuidPattern.test(meal.id)).map((meal) => ({
    id: meal.id, user_id: userId, source: meal.source, meal_type: meal.mealType, name_snapshot: meal.name,
    calories: meal.calories, protein_g: meal.proteinG, carbohydrates_g: meal.carbohydratesG, fat_g: meal.fatG,
    quantity_grams: meal.quantityGrams ?? null,
    user_confirmed: meal.confirmed, occurred_at: meal.occurredAt, created_at: meal.createdAt,
    plan_slot_id: meal.planSlotId ?? null, plan_option_id: meal.planOptionId ?? null,
  }));
  if (meals.length) { const { error } = await supabase.from('meal_entries').upsert(meals); if (error) throw error; }

  const weights = snapshot.weightEntries.filter((entry) => uuidPattern.test(entry.id)).map((entry) => ({
    id: entry.id, user_id: userId, weight_kg: entry.weightKg, recorded_at: entry.recordedAt,
  }));
  if (weights.length) { const { error } = await supabase.from('weight_entries').upsert(weights); if (error) throw error; }

  const sleepEntries = snapshot.sleepEntries.filter((entry) => uuidPattern.test(entry.id)).map((entry) => ({
    id: entry.id, user_id: userId, started_at: entry.startedAt, ended_at: entry.endedAt,
    duration_minutes: entry.durationMinutes, source: entry.source, quality: entry.quality ?? null,
    note: entry.note ?? null, external_id: entry.externalId ?? null, stages: entry.stages ?? {}, created_at: entry.createdAt,
  }));
  // La misma noche pudo llegar antes desde otro iPhone, con otro identificador.
  const nights = sleepEntries.filter((entry) => entry.external_id);
  if (nights.length) {
    const { error } = await supabase.from('sleep_entries').delete().eq('user_id', userId).in('external_id', nights.map((entry) => entry.external_id!)).not('id', 'in', `(${nights.map((entry) => entry.id).join(',')})`);
    if (error) throw error;
  }
  if (sleepEntries.length) { const { error } = await supabase.from('sleep_entries').upsert(sleepEntries); if (error) throw error; }

  const healthDocuments = snapshot.healthDocuments.filter((document) => uuidPattern.test(document.id)).map((document) => ({
    id: document.id, user_id: userId, filename: document.filename, mime_type: document.mimeType,
    summary: document.summary, uploaded_at: document.uploadedAt,
  }));
  if (healthDocuments.length) { const { error } = await supabase.from('health_documents').upsert(healthDocuments); if (error) throw error; }

  const sessions = snapshot.workoutSessions.filter((session) => uuidPattern.test(session.id));
  if (sessions.length) {
    const sessionRows = sessions.map((session) => ({
      id: session.id, user_id: userId, workout_day_id: session.workoutDayId, workout_title: session.workoutTitle,
      started_at: session.startedAt ?? new Date(new Date(session.completedAt).getTime() - session.durationMinutes * 60_000).toISOString(),
      completed_at: session.completedAt, duration_seconds: session.durationMinutes * 60,
      perceived_effort: session.perceivedEffort, feedback: session.feedback ?? null,
      source: session.source === 'apple_health' ? 'manual' : session.source ?? 'guided', activity_type: session.activityType ?? null,
      calories_burned: session.caloriesBurned ?? null, requirement_credit_minutes: session.requirementCreditMinutes ?? session.durationMinutes,
    }));
    const { error } = await supabase.from('workout_sessions').upsert(sessionRows); if (error) throw error;
    for (const session of sessions) {
      if (!session.exerciseResults?.length) continue;
      const { error: deleteError } = await supabase.from('workout_session_exercises').delete().eq('session_id', session.id);
      if (deleteError) throw deleteError;
      const rows = session.exerciseResults.map((result, index) => ({
        session_id: session.id, exercise_slug: result.exerciseSlug, exercise_name: result.exerciseName,
        order_index: index, target_reps: result.targetReps, completed_reps: result.completedReps,
        target_seconds: result.targetSeconds, completed_seconds: result.completedSeconds, difficulty: result.difficulty,
        started_at: session.startedAt ?? null, completed_at: session.completedAt,
        prescribed_load_kg: result.prescribedLoadKg ?? null, set_results: result.sets ?? [],
      }));
      const { data: inserted, error: exerciseError } = await supabase.from('workout_session_exercises').insert(rows).select('id,order_index');
      if (exerciseError) throw exerciseError;
      const repRows = (inserted ?? []).flatMap((row) => {
        const result = session.exerciseResults?.[row.order_index];
        return (result?.repTimestamps ?? []).map((occurredAt, index) => ({ session_exercise_id: row.id, rep_number: index + 1, occurred_at: occurredAt }));
      });
      if (repRows.length) { const { error: repError } = await supabase.from('workout_rep_events').insert(repRows); if (repError) throw repError; }
    }
  }
}

interface RemoteCopy { exists: boolean; updatedAt: string | null; snapshot: VitamateSnapshot | null }

async function readRemote(userId: string): Promise<RemoteCopy> {
  if (!supabase) throw new Error('Supabase no está configurado.');
  const { data, error } = await supabase.from('profiles').select('profile_data,updated_at').eq('id', userId).maybeSingle();
  if (error) throw error;
  const remoteData = (data?.profile_data ?? {}) as RemoteProfileData;
  const remote = remoteData.appSnapshot;
  return {
    exists: Boolean(data),
    updatedAt: data?.updated_at ?? null,
    snapshot: remote && SCHEMAS.includes(remote.schemaVersion ?? 0) ? normalizeVitamateSnapshot({ ...remote, cloudUpdatedAt: remoteData.snapshotUpdatedAt ?? remote.cloudUpdatedAt }) : null,
  };
}

/** Falso si otro dispositivo escribió entre la lectura y la escritura. */
async function writeRemote(userId: string, snapshot: VitamateSnapshot, seen: RemoteCopy): Promise<boolean> {
  const profile = snapshot.profile!;
  const row = {
    preferred_name: profile.preferredName, locale: profile.locale, timezone: profile.timezone, units: profile.units,
    profile_data: { appSnapshot: snapshot, snapshotUpdatedAt: snapshot.cloudUpdatedAt }, updated_at: snapshot.cloudUpdatedAt,
  };
  if (!seen.exists) {
    const { error } = await supabase!.from('profiles').insert({ id: userId, ...row });
    if (error?.code === '23505') return false;
    if (error) throw error;
    return true;
  }
  const { data, error } = await supabase!.from('profiles').update(row).eq('id', userId).eq('updated_at', seen.updatedAt!).select('id');
  if (error) throw error;
  return data.length > 0;
}

/**
 * Deja iguales este dispositivo y la nube. Si sólo cambió un lado, viaja ese;
 * si cambiaron los dos, se fusionan registro por registro.
 */
export async function reconcileCloudSnapshot(userId: string, local: VitamateSnapshot): Promise<{ snapshot: VitamateSnapshot; direction: 'uploaded' | 'downloaded' | 'same' }> {
  if (!supabase || !local.profile) throw new Error('Supabase no está configurado.');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const remote = await readRemote(userId);
    const base = baseOf(userId);
    const localAt = local.cloudUpdatedAt ?? local.profile.completedAt;
    const remoteAt = remote.snapshot?.cloudUpdatedAt ?? remote.snapshot?.profile?.completedAt;
    const settle = (snapshot: VitamateSnapshot, direction: 'uploaded' | 'downloaded' | 'same') => ({ snapshot, direction });
    if (remote.snapshot?.profile) {
      if (remoteAt === localAt) return settle(local, 'same');
      const mineChanged = base ? base.at !== localAt : Date.parse(localAt) > Date.parse(remoteAt!);
      const theirsChanged = base ? base.at !== remoteAt : !mineChanged;
      if (!mineChanged && theirsChanged) return settle(remote.snapshot, 'downloaded');
      if (theirsChanged && base) {
        const merged = { ...mergeSnapshots(base, local, remote.snapshot), cloudUpdatedAt: new Date().toISOString() };
        if (await writeRemote(userId, merged, remote)) return settle(merged, 'uploaded');
        continue;
      }
    }
    const snapshot = { ...local, cloudUpdatedAt: new Date().toISOString() };
    if (await writeRemote(userId, snapshot, remote)) return settle(snapshot, 'uploaded');
  }
  throw new Error('Tu cuenta está cambiando en otro dispositivo. Inténtalo en un momento.');
}

/** Lee la copia de la cuenta sin subir nada: entrar en un teléfono ajeno no
 * debe escribir el historial de otra persona. Nulo es «no hay copia»; un
 * fallo de red se lanza, para no confundirlo con una cuenta nueva. */
export async function fetchCloudSnapshot(userId: string): Promise<VitamateSnapshot | null> {
  return (await readRemote(userId)).snapshot;
}
