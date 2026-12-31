/**
 * VITACYCLE. Datos de salud menstrual y reproductiva.
 * No entran a la copia general de la cuenta, a Social, rachas, trofeos, widgets, juegos ni VITACOINS.
 */
export type CycleMode = 'cycle' | 'conceive' | 'pregnancy' | 'postpartum' | 'no_period' | 'perimenopause';
export const CYCLE_MODES: Record<CycleMode, { name: string; hint: string }> = {
  cycle: { name: 'Seguir mi ciclo', hint: 'Periodo, síntomas y patrones' },
  conceive: { name: 'Buscar un embarazo', hint: 'Pruebas, temperatura y observaciones' },
  pregnancy: { name: 'Embarazo', hint: 'Semanas, citas y cómo te sientes' },
  postpartum: { name: 'Posparto', hint: 'Recuperación, descanso y lactancia' },
  no_period: { name: 'Sin menstruación', hint: 'Síntomas y bienestar, sin predicciones' },
  perimenopause: { name: 'Perimenopausia y menopausia', hint: 'Cambios en tu patrón y síntomas' },
};
export const isCycleMode = (value: unknown): value is CycleMode => typeof value === 'string' && Object.hasOwn(CYCLE_MODES, value);

export type Flow = 'spotting' | 'light' | 'medium' | 'heavy' | 'yes';
export const FLOWS: Record<Flow, string> = { spotting: 'Manchado', light: 'Ligero', medium: 'Moderado', heavy: 'Abundante', yes: 'Sin especificar' };

export type Scale = 'energy' | 'stress' | 'rest' | 'wellbeing' | 'motivation' | 'focus';
export const SCALES: Record<Scale, { name: string; low: string; high: string }> = {
  energy: { name: 'Energía', low: 'Baja', high: 'Alta' }, stress: { name: 'Estrés', low: 'Nada', high: 'Mucho' }, rest: { name: 'Descanso', low: 'Malo', high: 'Muy bueno' },
  wellbeing: { name: 'Bienestar general', low: 'Mal', high: 'Muy bien' }, motivation: { name: 'Motivación', low: 'Baja', high: 'Alta' }, focus: { name: 'Concentración', low: 'Baja', high: 'Alta' },
};

export type CategoryId = 'products' | 'traits' | 'pain' | 'body' | 'mood' | 'sex' | 'discharge' | 'tests' | 'contraception' | 'transition' | 'pregnancy' | 'recovery' | 'feeding';
/** `level`: se puede decir qué tan fuerte. `one`: sólo una opción a la vez. */
export interface CycleCategory { name: string; kind: 'level' | 'many' | 'one'; adult?: boolean; modes?: CycleMode[]; options: Record<string, string> }
const BLEEDS: CycleMode[] = ['cycle', 'conceive', 'postpartum', 'perimenopause'];
export const CATEGORIES: Record<CategoryId, CycleCategory> = {
  products: { name: 'Productos menstruales', kind: 'many', modes: BLEEDS, options: { pad: 'Toalla', tampon: 'Tampón', cup: 'Copa', disc: 'Disco', underwear: 'Calzón menstrual', liner: 'Protector' } },
  traits: { name: 'Aspecto del sangrado', kind: 'many', modes: BLEEDS, options: { red: 'Rojo vivo', dark: 'Oscuro', brown: 'Café', pink: 'Rosado', clots: 'Con coágulos' } },
  pain: { name: 'Dolor', kind: 'level', options: { cramps: 'Cólicos', abdominal: 'Abdomen', pelvic: 'Pelvis', back: 'Espalda', headache: 'Cabeza', migraine: 'Migraña', breast: 'Senos sensibles', joints: 'Articulaciones' } },
  body: { name: 'Cuerpo', kind: 'level', options: { bloating: 'Inflamación', fatigue: 'Cansancio', nausea: 'Náuseas', dizzy: 'Mareo', constipation: 'Estreñimiento', diarrhea: 'Diarrea', acne: 'Acné', cravings: 'Antojos', hungry: 'Más apetito', no_appetite: 'Menos apetito' } },
  mood: { name: 'Ánimo', kind: 'many', options: { calm: 'Calma', happy: 'Alegría', confident: 'Confianza', sensitive: 'Sensibilidad', sad: 'Tristeza', anxious: 'Ansiedad', irritable: 'Irritabilidad', tearful: 'Ganas de llorar' } },
  transition: { name: 'Cambios de esta etapa', kind: 'level', modes: ['perimenopause', 'no_period'], options: { hot_flash: 'Bochornos', night_sweat: 'Sudor nocturno', insomnia: 'Insomnio', fog: 'Mente nublada', dryness: 'Resequedad vaginal', palpitations: 'Palpitaciones', urinary: 'Molestias al orinar' } },
  pregnancy: { name: 'Embarazo', kind: 'level', modes: ['pregnancy'], options: { heartburn: 'Agruras', swelling: 'Hinchazón', breathless: 'Falta de aire', leg_cramps: 'Calambres', tightening: 'Vientre duro', stretch: 'Piel tirante', urinate: 'Orinar seguido' } },
  recovery: { name: 'Recuperación', kind: 'level', modes: ['postpartum'], options: { scar: 'Molestia en cicatriz', perineum: 'Molestia en perineo', leak: 'Escapes de orina', afterpains: 'Entuertos' } },
  feeding: { name: 'Lactancia', kind: 'many', modes: ['postpartum'], options: { breastfed: 'Pecho', pumped: 'Extracción', bottle: 'Biberón', sore: 'Pezón adolorido', engorged: 'Pecho congestionado' } },
  discharge: { name: 'Flujo vaginal', kind: 'one', modes: ['cycle', 'conceive', 'no_period', 'perimenopause', 'pregnancy'], options: { dry: 'Seco', sticky: 'Pegajoso', creamy: 'Cremoso', eggwhite: 'Clara de huevo', watery: 'Acuoso', unusual: 'Distinto a lo usual' } },
  sex: { name: 'Vida sexual', kind: 'many', adult: true, options: { protected: 'Con protección', unprotected: 'Sin protección', solo: 'Masturbación', libido_high: 'Deseo alto', libido_low: 'Deseo bajo', sex_pain: 'Con molestia' } },
  tests: { name: 'Pruebas', kind: 'many', adult: true, options: { lh_negative: 'Ovulación: negativa', lh_positive: 'Ovulación: positiva', pregnancy_negative: 'Embarazo: negativa', pregnancy_positive: 'Embarazo: positiva', sti: 'Prueba de ITS' } },
  contraception: { name: 'Anticoncepción', kind: 'many', adult: true, modes: ['cycle', 'no_period', 'perimenopause', 'postpartum'], options: { pill: 'Pastilla tomada', pill_late: 'Pastilla tarde', pill_missed: 'Pastilla olvidada', patch: 'Cambio de parche', ring: 'Cambio de anillo', injection: 'Inyección', emergency: 'Emergencia' } },
};
/** Al marcar una, se quita la otra. */
const OPPOSITES: string[][] = [['protected', 'unprotected'], ['libido_high', 'libido_low'], ['lh_negative', 'lh_positive'], ['pregnancy_negative', 'pregnancy_positive'], ['pill', 'pill_late', 'pill_missed'], ['hungry', 'no_appetite']];
export const MARK_NAMES: Record<string, string> = Object.fromEntries(Object.values(CATEGORIES).flatMap(({ options }) => Object.entries(options)));
export const categoryOf = (mark: string): CategoryId | null => (Object.keys(CATEGORIES) as CategoryId[]).find((id) => Object.hasOwn(CATEGORIES[id].options, mark)) ?? null;
export function categoriesFor(mode: CycleMode, adult: boolean, hidden: readonly string[] = []): CategoryId[] {
  return (Object.keys(CATEGORIES) as CategoryId[]).filter((id) => (!CATEGORIES[id].modes || CATEGORIES[id].modes!.includes(mode)) && (adult || !CATEGORIES[id].adult) && !hidden.includes(id));
}

export type HealthPart = 'flow' | 'bbt' | 'discharge' | 'tests';
const HEALTH_PARTS: HealthPart[] = ['flow', 'bbt', 'discharge', 'tests'];
/** Lo anotado en un día. `marks`: opción → 1 a 3 según qué tan fuerte. */
export interface CycleDay {
  day: string; flow?: Flow;
  /** La persona dijo «aquí empezó» o «aquí terminó»: pesa más que cualquier cálculo. */
  start?: boolean; end?: boolean;
  marks: Record<string, number>; scales: Partial<Record<Scale, number>>;
  /** Temperatura al despertar, en °C. */
  bbt?: number; note?: string;
  /** Qué partes vinieron de Apple Health y no de la persona. */
  health?: HealthPart[];
  /** Partes que quitó a mano: Salud no las vuelve a llenar. */
  skip?: HealthPart[];
}
export const emptyDay = (day: string): CycleDay => ({ day, marks: {}, scales: {} });
export const dayIsEmpty = (day: CycleDay): boolean => !day.flow && !day.start && !day.end && day.bbt === undefined && !day.note && !Object.keys(day.marks).length && !Object.keys(day.scales).length;

/** Marca o quita una opción respetando las que son excluyentes. */
export function toggleMark(day: CycleDay, mark: string, level = 1): CycleDay {
  const marks = { ...day.marks };
  if (marks[mark] === level) delete marks[mark];
  else {
    const category = categoryOf(mark);
    if (category && CATEGORIES[category].kind === 'one') for (const other of Object.keys(CATEGORIES[category].options)) delete marks[other];
    for (const group of OPPOSITES) if (group.includes(mark)) for (const other of group) delete marks[other];
    marks[mark] = level;
  }
  return { ...day, marks };
}

export type Contraceptive = 'none' | 'pill' | 'patch' | 'ring' | 'implant' | 'injection' | 'hormonal_iud' | 'copper_iud' | 'condom' | 'other';
export const CONTRACEPTIVES: Record<Contraceptive, string> = {
  none: 'Ninguno', condom: 'Condón', copper_iud: 'DIU de cobre', pill: 'Pastillas', patch: 'Parche', ring: 'Anillo', hormonal_iud: 'DIU hormonal', implant: 'Implante', injection: 'Inyección', other: 'Otro',
};
/** Con descanso, el sangrado llega por calendario; no es una menstruación espontánea. */
export const CYCLIC_HORMONES: Contraceptive[] = ['pill', 'patch', 'ring'];
/** Suelen volver irregular o suspender el sangrado: no hay base para predecirlo. */
export const STEADY_HORMONES: Contraceptive[] = ['implant', 'injection', 'hormonal_iud'];
export const isHormonal = (method: Contraceptive): boolean => CYCLIC_HORMONES.includes(method) || STEADY_HORMONES.includes(method);
export interface MethodSpan { method: Contraceptive; from: string; to?: string }

export type Regularity = 'regular' | 'irregular' | 'unknown';
export type ReminderKind = 'period' | 'log' | 'medication' | 'weekly' | 'custom';
export const CYCLE_REMINDERS: Record<ReminderKind, string> = { period: 'Periodo estimado', log: 'Registro del día', medication: 'Medicamento o anticonceptivo', weekly: 'Tu semana de embarazo', custom: 'Personal' };
export interface CycleReminder {
  id: string; kind: ReminderKind; on: boolean; time: string;
  /** Días antes, sólo en el del periodo. */
  before?: number;
  /** Días de la semana (0 = domingo). Vacío es todos. */
  days?: number[];
  /** Fecha única, sólo en los personales. */
  date?: string;
  title?: string;
}
/** Lo que VITACOACH puede usar. Vida sexual, pruebas, anticoncepción, flujo, temperatura y notas nunca se comparten. */
export type CoachScope = 'status' | 'symptoms' | 'mood' | 'pregnancy';
export const COACH_SCOPES: Record<CoachScope, { name: string; hint: string }> = {
  status: { name: 'Etapa y día del ciclo', hint: 'Tu modalidad, el día y la fecha estimada' },
  symptoms: { name: 'Dolor y síntomas físicos', hint: 'Los de las últimas dos semanas, resumidos' },
  mood: { name: 'Energía, descanso y ánimo', hint: 'Promedios de la última semana' },
  pregnancy: { name: 'Semana de embarazo', hint: 'Sólo la semana, para cuidar tus recomendaciones' },
};
/** Cambia si se modifica el texto de lo que se autoriza: obliga a volver a preguntar. */
export const CONSENT_VERSION = 1;
export interface CycleSettings {
  on: boolean; mode: CycleMode; since: string;
  /** Fecha y versión de la autorización para guardar estos datos. */
  consent: { at: string; version: number };
  /** Lo que dijo saber de su ciclo. Nulo: no lo sabe o prefiere no decirlo. */
  cycleDays: number | null; periodDays: number | null; regularity: Regularity;
  methods: MethodSpan[];
  predictions: boolean;
  /** Mostrarlo también en el calendario general. */
  inCalendar: boolean;
  lock: boolean;
  /** Tapar la pantalla en el selector de apps. */
  shield: boolean;
  /** Decir de qué trata el aviso. Apagado, sólo «Tienes un recordatorio personal». */
  openNotices: boolean;
  hidden: CategoryId[];
  own: Array<{ id: string; name: string; kind: 'symptom' | 'medication' }>;
  reminders: CycleReminder[];
  coach: Partial<Record<CoachScope, string>>;
  health: { read: boolean; write: boolean };
}
export function defaultSettings(today: string, now = new Date()): CycleSettings {
  return { on: true, mode: 'cycle', since: today, consent: { at: now.toISOString(), version: CONSENT_VERSION }, cycleDays: null, periodDays: null, regularity: 'unknown', methods: [], predictions: true, inCalendar: true, lock: false, shield: true, openNotices: false, hidden: [], own: [], reminders: [], coach: {}, health: { read: false, write: false } };
}

/** Un tramo en una modalidad. Cambiar de modalidad cierra uno y abre otro: nada se borra ni se mezcla. */
export interface CycleStage { id: string; mode: CycleMode; from: string; to?: string }
export interface Pregnancy {
  id: string; /** Día en que lo confirmó en la app. */ confirmed: string; basis: 'lmp' | 'due' | 'care';
  due: string; endedAt?: string; /** Nulo: prefirió no decirlo. */ ending?: 'birth' | 'other' | null;
}
export type EventKind = 'visit' | 'scan' | 'study' | 'other';
export const EVENT_KINDS: Record<EventKind, string> = { visit: 'Cita médica', scan: 'Ultrasonido', study: 'Estudio', other: 'Otro' };
export interface CycleEvent { id: string; kind: EventKind; day: string; time?: string; title: string; note?: string; remind: boolean }
/** Sesión de movimientos del bebé: sólo lo contado, sin interpretarlo. */
export interface KickCount { id: string; at: string; minutes: number; count: number }
/** Un ciclo que la persona decidió sacar de sus promedios (o volver a incluir). */
export interface CycleFix { start: string; excluded: boolean }

export interface CycleRecords { settings: CycleSettings | null; days: Map<string, CycleDay>; stages: CycleStage[]; pregnancies: Pregnancy[]; events: CycleEvent[]; kicks: KickCount[]; fixes: CycleFix[]; /** Edad según su perfil. Sólo afina el punto de partida mientras hay pocos ciclos. */ age?: number | null }
export type RecordKind = 'settings' | 'day' | 'stage' | 'pregnancy' | 'event' | 'kick' | 'fix';
export const RECORD_KINDS: RecordKind[] = ['settings', 'day', 'stage', 'pregnancy', 'event', 'kick', 'fix'];
export interface CycleRecord { kind: RecordKind; key: string; at: string; /** Nulo: se borró. */ value: unknown }

// ---------- Fechas ----------
// Todo se cuenta en días de calendario, sin horas: ni el huso ni el horario de verano cambian un ciclo.

const DAY = 86_400_000;
export const isDayKey = (value: unknown): value is string => { if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const time = Date.parse(`${value}T00:00:00Z`); return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value; };
const utc = (key: string) => Date.parse(`${key}T00:00:00Z`);
export const shiftDay = (key: string, days: number): string => new Date(utc(key) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number => Math.round((utc(to) - utc(from)) / DAY);

// ---------- Validación ----------

const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, limit: number) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const time = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const inside = (value: unknown, low: number, high: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
const idOk = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
const optionalDay = (value: unknown) => isDayKey(value) ? { to: value } : {};

function cleanDay(value: Record<string, unknown>, key: string): CycleDay | null {
  if (!isDayKey(key)) return null;
  const marks = Object.fromEntries(Object.entries(object(value.marks) ? value.marks : {}).filter(([mark, level]) => (Object.hasOwn(MARK_NAMES, mark) || /^own:[\w-]{1,40}$/.test(mark)) && Number.isInteger(level) && inside(level, 1, 3)).slice(0, 80)) as Record<string, number>;
  const scales = Object.fromEntries(Object.entries(object(value.scales) ? value.scales : {}).filter(([scale, level]) => Object.hasOwn(SCALES, scale) && Number.isInteger(level) && inside(level, 1, 5))) as CycleDay['scales'];
  const note = text(value.note, 2_000);
  const parts = (list: unknown) => [...new Set((Array.isArray(list) ? list : []).filter((part): part is HealthPart => HEALTH_PARTS.includes(part as HealthPart)))];
  const health = parts(value.health);
  const skip = parts(value.skip);
  return {
    day: key, marks, scales, ...(typeof value.flow === 'string' && Object.hasOwn(FLOWS, value.flow) ? { flow: value.flow as Flow } : {}), ...(value.start === true ? { start: true } : {}), ...(value.end === true ? { end: true } : {}),
    ...(inside(value.bbt, 34, 42) ? { bbt: Math.round(value.bbt * 100) / 100 } : {}), ...(note ? { note } : {}), ...(health.length ? { health } : {}), ...(skip.length ? { skip } : {}),
  };
}
function cleanSettings(value: Record<string, unknown>): CycleSettings | null {
  if (!isCycleMode(value.mode) || !isDayKey(value.since) || !object(value.consent) || typeof value.consent.at !== 'string' || !Number.isInteger(value.consent.version)) return null;
  const base = defaultSettings(value.since);
  const flag = (name: 'on' | 'predictions' | 'inCalendar' | 'lock' | 'shield' | 'openNotices') => typeof value[name] === 'boolean' ? value[name] as boolean : base[name];
  const list = <T>(items: unknown, limit: number, clean: (item: Record<string, unknown>) => T | null) => (Array.isArray(items) ? items : []).filter(object).slice(0, limit).flatMap((item) => clean(item) ?? []);
  const health = object(value.health) ? value.health : {};
  return {
    on: flag('on'), mode: value.mode, since: value.since, consent: { at: text(value.consent.at, 40), version: value.consent.version as number },
    cycleDays: inside(value.cycleDays, 15, 90) ? Math.round(value.cycleDays) : null, periodDays: inside(value.periodDays, 1, 15) ? Math.round(value.periodDays) : null,
    regularity: value.regularity === 'regular' || value.regularity === 'irregular' ? value.regularity : 'unknown',
    methods: list(value.methods, 40, (item) => typeof item.method === 'string' && Object.hasOwn(CONTRACEPTIVES, item.method) && isDayKey(item.from) ? { method: item.method as Contraceptive, from: item.from, ...optionalDay(item.to) } : null),
    predictions: flag('predictions'), inCalendar: flag('inCalendar'), lock: flag('lock'), shield: flag('shield'), openNotices: flag('openNotices'),
    hidden: (Array.isArray(value.hidden) ? value.hidden : []).filter((id): id is CategoryId => typeof id === 'string' && Object.hasOwn(CATEGORIES, id)),
    own: list(value.own, 30, (item) => idOk(item.id) && text(item.name, 40) ? { id: item.id, name: text(item.name, 40), kind: item.kind === 'medication' ? 'medication' as const : 'symptom' as const } : null),
    reminders: list(value.reminders, 20, (item) => idOk(item.id) && typeof item.kind === 'string' && Object.hasOwn(CYCLE_REMINDERS, item.kind) && time(item.time) ? {
      id: item.id, kind: item.kind as ReminderKind, on: item.on === true, time: item.time, ...(inside(item.before, 0, 7) ? { before: Math.round(item.before) } : {}),
      ...(Array.isArray(item.days) ? { days: [...new Set(item.days.filter((day): day is number => Number.isInteger(day) && inside(day, 0, 6)))].sort() } : {}), ...(isDayKey(item.date) ? { date: item.date } : {}), ...(text(item.title, 60) ? { title: text(item.title, 60) } : {}),
    } : null),
    coach: Object.fromEntries(Object.entries(object(value.coach) ? value.coach : {}).filter(([scope, at]) => Object.hasOwn(COACH_SCOPES, scope) && typeof at === 'string')) as CycleSettings['coach'],
    health: { read: health.read === true, write: health.write === true },
  };
}
/** Deja sólo lo que se reconoce. Lo usan la app y el servidor: nada desconocido se guarda. Nulo si no sirve. */
export function cleanRecord(kind: RecordKind, key: string, value: unknown): unknown {
  if (!object(value) || !(kind === 'day' || kind === 'fix' ? isDayKey(key) : idOk(key))) return null;
  if (kind === 'day') return cleanDay(value, key);
  if (kind === 'settings') return key === 'me' ? cleanSettings(value) : null;
  if (kind === 'fix') return { start: key, excluded: value.excluded === true } satisfies CycleFix;
  if (kind === 'stage') return isCycleMode(value.mode) && isDayKey(value.from) ? { id: key, mode: value.mode, from: value.from, ...optionalDay(value.to) } satisfies CycleStage : null;
  if (kind === 'kick') return typeof value.at === 'string' && Number.isFinite(Date.parse(value.at)) && inside(value.minutes, 0, 600) && inside(value.count, 0, 500) ? { id: key, at: value.at, minutes: Math.round(value.minutes), count: Math.round(value.count) } satisfies KickCount : null;
  if (kind === 'event') return typeof value.kind === 'string' && Object.hasOwn(EVENT_KINDS, value.kind) && isDayKey(value.day) ? { id: key, kind: value.kind as EventKind, day: value.day, ...(time(value.time) ? { time: value.time } : {}), title: text(value.title, 80), ...(text(value.note, 1_000) ? { note: text(value.note, 1_000) } : {}), remind: value.remind === true } satisfies CycleEvent : null;
  return isDayKey(value.confirmed) && isDayKey(value.due) && ['lmp', 'due', 'care'].includes(value.basis as string) ? {
    id: key, confirmed: value.confirmed, basis: value.basis as Pregnancy['basis'], due: value.due, ...(isDayKey(value.endedAt) ? { endedAt: value.endedAt, ending: value.ending === 'birth' || value.ending === 'other' ? value.ending : null } : {}),
  } satisfies Pregnancy : null;
}

/** Arma la vista de trabajo a partir de los registros sueltos. */
export function collectRecords(records: Iterable<CycleRecord>): CycleRecords {
  const all: CycleRecords = { settings: null, days: new Map(), stages: [], pregnancies: [], events: [], kicks: [], fixes: [] };
  for (const { kind, key, value } of records) {
    if (value === null) continue;
    if (kind === 'settings') all.settings = value as CycleSettings;
    else if (kind === 'day') all.days.set(key, value as CycleDay);
    else if (kind === 'stage') all.stages.push(value as CycleStage);
    else if (kind === 'pregnancy') all.pregnancies.push(value as Pregnancy);
    else if (kind === 'event') all.events.push(value as CycleEvent);
    else if (kind === 'kick') all.kicks.push(value as KickCount);
    else all.fixes.push(value as CycleFix);
  }
  all.stages.sort((left, right) => left.from.localeCompare(right.from));
  all.pregnancies.sort((left, right) => left.confirmed.localeCompare(right.confirmed));
  all.events.sort((left, right) => `${left.day}${left.time ?? ''}`.localeCompare(`${right.day}${right.time ?? ''}`));
  all.kicks.sort((left, right) => right.at.localeCompare(left.at));
  return all;
}
