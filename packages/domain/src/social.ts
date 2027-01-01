import { activeDayKeys, computeLevel, computeStreak, type EngagementHistory } from './engagement/progress.js';
import { addDays } from './engagement/routine.js';
import { isTrainingSession, localDateKey } from './index.js';

export interface SocialPerson { id: string; username: string; name: string; avatar?: string | null; verified?: boolean; /** La cuenta de VITAMATE: se le sigue, no se le agrega. */ official?: boolean }
export interface SocialActivity {
  streak: number;
  level: number;
  weeklyTarget: number;
  sessions: number;
  activeDays: number;
  activeToday: boolean;
}
/** Lo que ve quien recibió tu solicitud, antes de aceptarla. */
export type SocialRequestCard = SocialPerson & { memberSince: string; mutual: string[]; mutualCount: number; sharing: boolean; streak?: number; level?: number };
export type SocialFriend = SocialPerson & { sharing: boolean } & Partial<SocialActivity>;
export type CheerKind = 'great' | 'streak' | 'train' | 'steady' | 'congrats' | 'rest';
export interface SocialCheer { id: string; kind: CheerKind; createdAt: string; read: boolean; from: SocialPerson }
export type ChallengeMode = 'together' | 'versus';
export type ChallengeMetric = 'plan' | 'sessions' | 'minutes' | 'active_days' | 'meal_days' | 'run_km' | 'run_days';
export type ChallengeMember = SocialPerson & { status: 'invited' | 'joined'; score: number | null };
export interface SocialChallenge {
  id: string;
  mode: ChallengeMode;
  metric: ChallengeMetric;
  target: number | null;
  startsOn: string;
  endsOn: string;
  status: 'invited' | 'joined';
  finished: boolean;
  creator: SocialPerson | null;
  members: ChallengeMember[];
}
export interface SocialOverview {
  me: (SocialPerson & SocialActivity & { sharing: boolean; emailNotices?: boolean }) | null;
  friends: SocialFriend[];
  incoming: SocialPerson[];
  outgoing: SocialPerson[];
  blocked: SocialPerson[];
  cheers: SocialCheer[];
  challenges: SocialChallenge[];
}
export interface NewChallenge { mode: ChallengeMode; metric: ChallengeMetric; target: number | null; days: number; friendIds: string[] }

/** Al abrirlo, la app manda la solicitud a esa persona. */
export const friendInviteUrl = (username: string): string => `https://api.vitamate.mx/amigo/${username}`;

export const CHEERS: Record<CheerKind, string> = {
  great: '¡Vas muy bien!',
  streak: '¡No sueltes la racha!',
  train: '¿Entrenamos hoy?',
  steady: '¡Qué constancia!',
  congrats: '¡Felicidades!',
  rest: 'Descansar también cuenta',
};

export const CHALLENGE_METRICS: Record<ChallengeMetric, { label: string; hint: string; unit: string }> = {
  plan: { label: 'Cumplir mi plan', hint: 'Cada quien contra sus propias sesiones de la semana. Es lo más parejo si entrenan distinto.', unit: '%' },
  sessions: { label: 'Entrenamientos', hint: 'Cuentan hasta 2 al día.', unit: 'entrenamientos' },
  minutes: { label: 'Minutos de ejercicio', hint: 'Cuentan hasta 120 al día: descansar también es parte.', unit: 'min' },
  active_days: { label: 'Días activos', hint: 'Días en que registraste algo.', unit: 'días' },
  meal_days: { label: 'Días registrando comidas', hint: 'Importa registrar, no cuánto comiste.', unit: 'días' },
  run_km: { label: 'Kilómetros a pie', hint: 'Correr, caminar y senderismo en VITARUN. Cuentan hasta 20 km al día y sólo lo que cada quien autoriza.', unit: 'km' },
  run_days: { label: 'Días en VITARUN', hint: 'Días con alguna actividad en VITARUN que cada quien autorizó a contar.', unit: 'días' },
};
export const CHALLENGE_DAYS = [7, 14, 30] as const;

/** Meta de equipo sugerida: alcanzable para personas que entrenan 3 veces por semana. */
export function suggestedTarget(metric: ChallengeMetric, people: number, days: number): number | null {
  const weeks = days / 7;
  const perPerson = { plan: null, sessions: 3 * weeks, minutes: 120 * weeks, active_days: 5 * weeks, meal_days: 5 * weeks, run_km: 12 * weeks, run_days: 3 * weeks }[metric];
  return perPerson === null ? null : Math.max(1, Math.round(perPerson * people));
}

/** Lo que ve la gente en su reto: avance del grupo y lugares. */
export function challengeStanding(challenge: SocialChallenge): { ranking: Array<ChallengeMember & { place: number }>; total: number; ratio: number; done: boolean; winners: ChallengeMember[] } {
  const joined = challenge.members.filter((member) => member.status === 'joined').sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name));
  const ranking = joined.map((member) => ({ ...member, place: 1 + joined.filter((other) => (other.score ?? 0) > (member.score ?? 0)).length }));
  const sum = joined.reduce((value, member) => value + (member.score ?? 0), 0);
  const total = challenge.metric === 'plan' ? Math.round(sum / Math.max(1, joined.length)) : sum;
  const goal = challenge.metric === 'plan' ? 100 : challenge.target ?? 0;
  const ratio = goal ? Math.min(1, total / goal) : 0;
  const best = ranking[0]?.score ?? 0;
  return { ranking, total, ratio, done: challenge.mode === 'together' && ratio >= 1, winners: challenge.finished && challenge.mode === 'versus' && best > 0 ? ranking.filter((member) => member.score === best) : [] };
}

/** Orden de la semana: primero quien más cumple su propio plan, no quien más entrena. */
export function weeklyRatio(person: Partial<SocialActivity>): number {
  return Math.min(1, (person.sessions ?? 0) / Math.max(1, person.weeklyTarget ?? 1));
}
export function rankWeek<T extends SocialPerson & Partial<SocialActivity>>(people: T[]): T[] {
  return [...people].sort((a, b) => weeklyRatio(b) - weeklyRatio(a) || (b.activeDays ?? -1) - (a.activeDays ?? -1) || (b.streak ?? 0) - (a.streak ?? 0) || a.name.localeCompare(b.name));
}

export const daysLeft = (endsOn: string, today = localDateKey()): number =>
  Math.max(0, Math.round((Date.parse(`${endsOn}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) + 1);

export const normalizeUsername = (value: string): string =>
  value.trim().replace(/^@/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s.-]+/g, '_').replace(/[^a-z0-9_]/g, '').slice(0, 20);
export const isUsername = (value: string): boolean => /^[a-z][a-z0-9_]{2,19}$/.test(value);

export interface SocialActivityUpdate {
  from: string;
  to: string;
  streak: number;
  streakUntil: string | null;
  level: number;
  weeklyTarget: number;
  days: Array<{ day: string; sessions: number; minutes: number; meals: number; active: boolean }>;
}

/** Resumen diario que se comparte. Sólo conteos: ni pesos, ni calorías, ni nombres de alimentos. */
export function socialActivity(history: EngagementHistory, now = new Date()): SocialActivityUpdate {
  const today = localDateKey(now);
  const from = localDateKey(addDays(now, -37));
  const active = activeDayKeys(history, now);
  const streak = computeStreak(active, now);
  const days = new Map<string, SocialActivityUpdate['days'][number]>();
  const at = (key: string) => {
    const known = days.get(key) ?? { day: key, sessions: 0, minutes: 0, meals: 0, active: false };
    days.set(key, known);
    return known;
  };
  active.forEach((key) => { if (key >= from && key <= today) at(key).active = true; });
  history.meals.forEach((meal) => {
    const key = localDateKey(new Date(meal.occurredAt));
    if (key >= from && key <= today) at(key).meals = Math.min(100, at(key).meals + 1);
  });
  history.workoutSessions.filter(isTrainingSession).forEach((session) => {
    const key = localDateKey(new Date(session.completedAt));
    if (key < from || key > today) return;
    const day = at(key);
    day.sessions = Math.min(20, day.sessions + 1);
    day.minutes = Math.min(1_440, day.minutes + Math.max(0, Math.round(session.durationMinutes || 0)));
  });
  return {
    from, to: today,
    streak: streak.current,
    // Los comodines cubren días sin registro aunque la persona no abra la app.
    streakUntil: streak.current ? localDateKey(addDays(now, (streak.activeToday ? 1 : 0) + streak.shields)) : null,
    level: computeLevel(history).number,
    weeklyTarget: Math.min(7, Math.max(1, history.profile.weeklyTrainingDays)),
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
  };
}
