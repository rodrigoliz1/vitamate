import type { VitamateSnapshot } from './localRepository';

/**
 * Lo último que este dispositivo y la nube tuvieron en común. Con ello se
 * distingue «lo borré aquí» de «lo agregaron en otro lado» sin guardar dos
 * copias completas: basta una huella por registro.
 */
export interface SnapshotBase {
  owner: string;
  /** `cloudUpdatedAt` de la copia compartida. */
  at: string;
  lists: Record<ListName, Record<string, string>>;
  fields: Record<string, string>;
}

const LISTS = {
  meals: (item) => item.id,
  personalFoods: (item) => item.id,
  // Apple Health da el mismo registro a dos iPhones: cuenta una sola vez.
  workoutSessions: (item) => item.id,
  weightEntries: (item) => item.id,
  sleepEntries: (item) => item.externalId ?? item.id,
  coachMessages: (item) => item.id,
  coachMemories: (item) => item.key,
  healthDocuments: (item) => item.id,
  reminders: (item) => item.id,
  reminderLogs: (item) => item.id,
  waterLogs: (item) => item.id,
  mealPlans: (item) => item.weekStart,
  favoriteDishes: (item) => item.id,
  habits: (item) => item.id,
  lessons: (item) => item.id,
  habitLogs: (item) => item.id,
  quits: (item) => item.id,
  quitEvents: (item) => item.id,
  intimacy: (item) => item.id,
} satisfies { [K in keyof VitamateSnapshot]?: VitamateSnapshot[K] extends Array<infer Item> ? (item: Item) => string : never };
export type ListName = keyof typeof LISTS;
const FIELDS = ['profile', 'nutritionTarget', 'workoutPlan', 'preferences'] as const;

/** El orden de cada lista tras fusionarla; las demás conservan el de la copia más reciente. */
const ORDER: Partial<Record<ListName, [field: string, direction: 1 | -1]>> = {
  meals: ['createdAt', -1], workoutSessions: ['completedAt', -1], weightEntries: ['recordedAt', -1], sleepEntries: ['endedAt', -1],
  coachMessages: ['createdAt', 1], healthDocuments: ['uploadedAt', -1], reminders: ['createdAt', -1], reminderLogs: ['completedAt', -1], waterLogs: ['at', -1], mealPlans: ['weekStart', 1],
  favoriteDishes: ['createdAt', 1], lessons: ['at', -1], habits: ['createdAt', 1], habitLogs: ['day', -1], quits: ['createdAt', 1], quitEvents: ['at', -1], intimacy: ['at', -1],
};
const LIMIT: Partial<Record<ListName, number>> = { sleepEntries: 180, reminderLogs: 1_500, waterLogs: 2_000, coachMemories: 60, healthDocuments: 20, favoriteDishes: 20, habits: 40, lessons: 400, habitLogs: 4_000, quits: 20, quitEvents: 4_000, intimacy: 4_000 };

/** Postgres devuelve las llaves de un JSON en otro orden. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => (left < right ? -1 : 1)).map(([key, item]) => [key, canonical(item)]));
}

export function fingerprint(value: unknown): string {
  const text = JSON.stringify(canonical(value)) ?? '';
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

type Item = Record<string, unknown>;
const items = (snapshot: VitamateSnapshot, name: ListName) => new Map((snapshot[name] as unknown as Item[]).map((item) => [(LISTS[name] as unknown as (value: Item) => string)(item), item]));
const goalsOf = (snapshot: VitamateSnapshot) => new Map(snapshot.engagement.goals.map((goal) => [goal.id, goal]));

const known = new WeakMap<object, string>();
/** Los registros no se modifican, se reemplazan: la huella de uno que no cambió sigue siendo la misma y no se recalcula al sincronizar. */
function printOf(item: unknown): string {
  if (!item || typeof item !== 'object') return fingerprint(item);
  let print = known.get(item);
  if (print === undefined) { print = fingerprint(item); known.set(item, print); }
  return print;
}

export function snapshotBase(owner: string, snapshot: VitamateSnapshot): SnapshotBase {
  const prints = (entries: Map<string, unknown>) => Object.fromEntries([...entries].map(([key, item]) => [key, printOf(item)]));
  return {
    owner,
    at: snapshot.cloudUpdatedAt ?? '',
    lists: Object.fromEntries((Object.keys(LISTS) as ListName[]).map((name) => [name, prints(items(snapshot, name))])) as SnapshotBase['lists'],
    fields: { ...Object.fromEntries(FIELDS.map((name) => [name, fingerprint(snapshot[name])])), ...Object.fromEntries(Object.entries(prints(goalsOf(snapshot))).map(([id, print]) => [`goal:${id}`, print])) },
  };
}

function mergeMaps<T>(local: Map<string, T>, remote: Map<string, T>, known: (key: string) => string | undefined, localWins: boolean): T[] {
  const result: T[] = [];
  const [first, second] = localWins ? [local, remote] : [remote, local];
  for (const key of new Set([...first.keys(), ...second.keys()])) {
    const mine = local.get(key);
    const theirs = remote.get(key);
    const base = known(key);
    if (mine && theirs) {
      const mineChanged = fingerprint(mine) !== base;
      const theirsChanged = fingerprint(theirs) !== base;
      result.push(mineChanged === theirsChanged ? (localWins ? mine : theirs) : mineChanged ? mine : theirs);
      continue;
    }
    const only = (mine ?? theirs)!;
    // Falta de un lado: es nuevo del otro, o allí se borró. Una edición posterior al borrado lo conserva.
    if (base === undefined || fingerprint(only) !== base) result.push(only);
  }
  return result;
}

/** Une dos copias que cambiaron por separado. Ante un choque real gana la más reciente. */
export function mergeSnapshots(base: SnapshotBase, local: VitamateSnapshot, remote: VitamateSnapshot): VitamateSnapshot {
  const localWins = Date.parse(local.cloudUpdatedAt ?? '') >= Date.parse(remote.cloudUpdatedAt ?? '');
  const newest = localWins ? local : remote;
  const merged = { ...newest } as VitamateSnapshot;
  for (const name of Object.keys(LISTS) as ListName[]) {
    const list = mergeMaps(items(local, name), items(remote, name), (key) => base.lists[name]?.[key], localWins);
    const [field, direction] = ORDER[name] ?? [];
    if (field) list.sort((left, right) => direction! * String(left[field]).localeCompare(String(right[field])));
    const limit = LIMIT[name];
    const kept = name === 'coachMessages' ? list.slice(-200) : name === 'mealPlans' ? list.slice(-3) : limit ? list.slice(0, limit) : list;
    (merged as unknown as Record<string, unknown>)[name] = kept;
  }
  for (const name of FIELDS) {
    const mineChanged = fingerprint(local[name]) !== base.fields[name];
    const theirsChanged = fingerprint(remote[name]) !== base.fields[name];
    (merged as unknown as Record<string, unknown>)[name] = mineChanged === theirsChanged ? newest[name] : mineChanged ? local[name] : remote[name];
  }
  const trophies = { ...remote.engagement.trophies };
  for (const [id, at] of Object.entries(local.engagement.trophies)) if (!trophies[id] || at < trophies[id]) trophies[id] = at;
  merged.engagement = {
    trophies,
    goals: mergeMaps(goalsOf(local), goalsOf(remote), (id) => base.fields[`goal:${id}`], localWins).slice(0, 30),
    level: Math.max(local.engagement.level, remote.engagement.level),
  };
  merged.planSelectionCompleted = local.planSelectionCompleted || remote.planSelectionCompleted;
  merged.hiddenHealthIds = [...new Set([...(local.hiddenHealthIds ?? []), ...(remote.hiddenHealthIds ?? [])])].slice(-500);
  return merged;
}
