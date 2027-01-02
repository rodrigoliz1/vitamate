import type { MealType, WeightEntry, MealEntry, WorkoutSession, SleepEntry } from '../index.js';

export type ProKind = 'nutrition' | 'training';
export const PRO_KINDS: readonly ProKind[] = ['nutrition', 'training'];
/** Sube cuando cambia lo que la persona acepta al vincularse; las autorizaciones anteriores conservan su número. */
export const PRO_CONSENT_VERSION = 1;
export const PRO_TERMS_VERSION = 1;

export type ProScope = 'basics' | 'diet' | 'meals' | 'workouts' | 'body' | 'sleep' | 'health' | 'device' | 'team';
/** Cada permiso, qué entrega y para quién tiene sentido. Apple Health y el equipo empiezan apagados. */
export const PRO_SCOPES: ReadonlyArray<{ id: ProScope; label: string; detail: string; kinds: readonly ProKind[]; on: boolean }> = [
  { id: 'basics', label: 'Datos generales', detail: 'Edad, estatura, objetivo, nivel de actividad y horarios.', kinds: PRO_KINDS, on: true },
  { id: 'diet', label: 'Preferencias y alergias', detail: 'Alergias, tipo de alimentación, gustos y suplementos.', kinds: ['nutrition'], on: true },
  { id: 'meals', label: 'Comidas registradas', detail: 'Lo que anotas que comiste, con cantidades y horarios.', kinds: ['nutrition'], on: true },
  { id: 'workouts', label: 'Entrenamientos registrados', detail: 'Tus sesiones, series, repeticiones y pesos.', kinds: ['training'], on: true },
  { id: 'body', label: 'Peso', detail: 'Tu peso actual y los anteriores.', kinds: PRO_KINDS, on: true },
  { id: 'sleep', label: 'Sueño', detail: 'Las horas de sueño que registras.', kinds: PRO_KINDS, on: false },
  { id: 'health', label: 'Condiciones de salud', detail: 'Lo que marcaste al crear tu cuenta: embarazo, diabetes, lesiones u otras.', kinds: PRO_KINDS, on: false },
  { id: 'device', label: 'Datos de Apple Health', detail: 'Incluye los entrenamientos y el sueño que vienen de tu iPhone o Apple Watch.', kinds: PRO_KINDS, on: false },
  { id: 'team', label: 'Coordinación entre tus profesionales', detail: 'Quienes te atienden ven los objetivos y resúmenes que compartan entre sí. Nunca sus expedientes.', kinds: PRO_KINDS, on: false },
];
export const scopesFor = (kinds: readonly ProKind[]) => PRO_SCOPES.filter((scope) => scope.kinds.some((kind) => kinds.includes(kind)));

export type ProState = 'draft' | 'pending' | 'review' | 'verified' | 'rejected' | 'suspended';
export interface ProHours { days: number[]; from: string; to: string; minutes: number; timezone: string }
export interface ProCardInfo {
  name: string; photo?: string; nationality?: string; country?: string; city?: string; bio?: string; education?: string; experienceYears?: number;
  modality?: Array<'in_person' | 'remote'>; specialties?: string[]; services?: string[]; population?: string[]; languages?: string[]; place?: string;
  phone?: string; email?: string; hours?: ProHours; autoReply?: string;
}
export interface ProCredential { id: string; kind: 'license' | 'degree' | 'certificate'; area: ProKind; title: string; institution: string; number: string | null; year: number | null; file: string | null; state: 'pending' | 'valid' | 'rejected' }
export interface ProCard { id: string; card: ProCardInfo; kinds: ProKind[]; licensed: boolean; verified: boolean; verifiedAt: string | null; openCode: boolean; code: string; credentials: Array<Pick<ProCredential, 'kind' | 'area' | 'title' | 'institution' | 'number' | 'year'>> }

export interface Per100 { kcal: number; protein: number; carbs: number; fat: number }
export const DIET_UNITS = ['g', 'ml', 'pieza', 'taza', 'cucharada', 'cucharadita', 'rebanada', 'porción'] as const;
export type DietUnit = typeof DIET_UNITS[number];
export interface DietItem {
  id: string; name: string; quantity: number; unit: DietUnit;
  /** Peso real de esa cantidad: es lo único con lo que se calculan nutrientes. Nulo si no se conoce. */
  grams: number | null; state: 'raw' | 'cooked' | null; per100: Per100 | null;
  /** De dónde salen los nutrientes. */
  source: 'vitamate' | 'open_food_facts' | 'usda' | 'professional'; foodId?: string;
}
export interface DietOption { id: string; name: string; items: DietItem[]; steps: string[]; note: string }
/** La primera opción es la indicada; las demás son alternativas que el profesional autoriza. */
export interface DietMeal { id: string; label: string; time: string; mealType: MealType; options: DietOption[]; note: string }
export interface DietDay { meals: DietMeal[] }
export interface DietTarget { calories: number | null; proteinG: number | null; carbohydratesG: number | null; fatG: number | null; waterMl: number | null }
export interface DietPlan { days: DietDay[]; target: DietTarget; notes: string }

export interface TrainingExercise {
  id: string; slug: string; name: string; sets: number; repsMin: number | null; repsMax: number | null; seconds: number | null; loadKg: number | null;
  rpe: number | null; rir: number | null; tempo: string; restSeconds: number; note: string; alternatives: Array<{ slug: string; name: string }>;
}
export interface TrainingDay { id: string; name: string; weekday: number | null; minutes: number; warmup: string; cooldown: string; exercises: TrainingExercise[] }
export interface TrainingWeekPlan { label: string; days: TrainingDay[] }
export interface TrainingPlan { goal: string; weeks: TrainingWeekPlan[]; notes: string }

export type PlanState = 'draft' | 'offered' | 'active' | 'paused' | 'ended';
export interface PatientPlan<T = DietPlan | TrainingPlan> { id: string; link: string; kind: ProKind; state: 'active' | 'offered' | 'paused'; version: number; title: string; starts: string; ends: string | null; reviewOn: string | null; publishedAt: string; author: string; value: T }
export type FormQuestion = { id: string; label: string; type: 'scale' | 'choice' | 'text' | 'yesno' | 'number'; options?: string[] };
export interface ProForm { id: string; link: string; title: string; every: 'once' | 'daily' | 'weekly' | 'biweekly' | 'monthly'; starts: string; questions: FormQuestion[]; last: string | null }
export type AppointmentState = 'requested' | 'proposed' | 'confirmed' | 'cancelled' | 'done' | 'missed';
export interface ProAppointment { id: string; link: string; starts: string; ends: string; timezone: string; modality: 'in_person' | 'remote'; state: AppointmentState; note: string }
export interface PatientLink { id: string; state: 'requested' | 'active' | 'ended'; kinds: ProKind[]; pro: ProCard; hours: ProHours | null; org: { name: string; kind: 'clinic' | 'gym' } | null; startedAt: string | null; endedAt: string | null; scopes: ProScope[]; unread: number }
/** Todo lo que la app de la persona necesita de sus profesionales, en una sola lectura. */
export interface ProMine { links: PatientLink[]; plans: PatientPlan[]; forms: ProForm[]; appointments: ProAppointment[]; unseen: string[] }
export const NO_PRO: ProMine = { links: [], plans: [], forms: [], appointments: [], unseen: [] };

export interface ProMessage { id: string; mine: boolean; kind: 'text' | 'file' | 'request' | 'help'; plan: string | null; state: 'open' | 'accepted' | 'declined' | null; text: string; file: { path: string; name: string; type: string } | null; createdAt: string; read: boolean }
export interface PlanSummary { id: string; kind: ProKind; state: PlanState; version: number; title: string; starts: string | null; ends: string | null; reviewOn: string | null; pending: boolean }
export interface PatientRow { id: string; name: string | null; kinds: ProKind[]; state: 'requested' | 'active'; org: string | null; createdAt: string; startedAt: string | null; scopes: ProScope[]; unread: number; requests: number; answers: number; next: string | null; seenAt: string | null; plans: PlanSummary[] }
export interface SharedData {
  id: string; name: string | null; kinds: ProKind[]; scopes: ProScope[]; since: string;
  basics: Record<string, unknown> | null; diet: { allergies?: string[]; dietaryPattern?: string; favoriteFoods?: string[]; dislikedFoods?: string[]; preferredCuisines?: string[]; supplements?: unknown } | null;
  health: { safetyFlags: string[] } | null; weights: WeightEntry[] | null; weightKg: number | null; meals: MealEntry[] | null; workouts: WorkoutSession[] | null; sleep: SleepEntry[] | null;
}

/** Un expediente de la lista: relación activa, terminada o restaurada de un respaldo. */
export interface CaseRow { id: string; name: string | null; state: 'active' | 'ended' | 'restored'; kinds: ProKind[]; since: string | null; endedAt: string | null; records: number; plans: number; restoredAt?: string }
export interface CasePlan { id: string; kind: ProKind; title: string; state: PlanState; version: number; draft: boolean; versions: Array<{ version: number; title: string; starts: string; ends: string | null; publishedAt: string }> }
export interface CaseRecord { id: string; area: ProKind; kind: 'history' | 'assessment' | 'measurement' | 'note' | 'document' | 'goal' | 'summary'; replaces: string | null; shared: boolean; day: string; created_at: string; value: Record<string, unknown> }
/** Todo lo que el profesional escribió y lo que la persona le contestó. Los mensajes no forman parte del expediente. */
export interface CaseFile {
  type: 'case'; id: string; name: string | null; state: 'active' | 'ended'; kinds: ProKind[]; since: string | null; endedAt: string | null; exportedAt: string;
  pro: { name: string; org: string | null; licensed: boolean; place: string | null; city: string | null; phone: string | null; email: string | null; credentials: Array<Pick<ProCredential, 'kind' | 'area' | 'title' | 'institution' | 'number'>> };
  records: CaseRecord[]; plans: CasePlan[];
  forms: Array<{ id: string; title: string; every: string; starts: string; active: boolean; questions: FormQuestion[] }>; answers: Array<{ id: string; form: string; day: string; answers: Record<string, string | number | boolean> }>;
  appointments: Array<Omit<ProAppointment, 'link'>>; consents: Array<{ scope: ProScope | 'care'; granted: boolean; version: number; at: string }>;
}
export interface CasePlanFile { type: 'plan'; case: string; plan: string; version: number; kind: ProKind; title: string; value: DietPlan | TrainingPlan }
export interface BackupBase { type: 'base'; exportedAt: string; kinds: ProKind[]; card: ProCardInfo; templates: string[] }
export interface BackupTemplate { type: 'template'; id: string; kind: string; title: string; value: unknown }
/** El texto exacto y su sello: al restaurar se comprueba que nadie lo cambió. */
export interface SealedPart { text: string; seal: string }
