import { localDateKey } from './index.js';

export type QuitKind = 'cigarettes' | 'vape' | 'alcohol' | 'cannabis' | 'drugs' | 'pills' | 'gambling' | 'porn' | 'phone' | 'sugar' | 'caffeine' | 'shopping' | 'games' | 'other';
export interface QuitPlan { trigger: string; action: string }
/** Algo que la persona quiere dejar o reducir. Es privado: nunca sale a Social. */
export interface Quit {
  id: string; kind: QuitKind; name: string; mode: 'quit' | 'reduce';
  startAt: string; createdAt: string; endedAt?: string | null;
  /** Cuánto consumía al día y, si va a reducir, su límite. */
  usualPerDay: number | null; limitPerDay: number | null; costPerDay: number | null;
  reasons: string[]; plans: QuitPlan[];
  supportName: string; supportPhone: string;
  checkInTime: string | null;
  /** Contestó que hay riesgo al dejarlo de golpe. */
  medical?: boolean;
  /** Avisos que dicen de qué se trata; apagado, sólo «Un momento para ti». */
  openNotices: boolean; shareWithCoach: boolean;
}
/** `check` es la respuesta del día (`id`: `check:quitId:día`); `urge`, unas ganas que pasaron; `slip`, un tropiezo. */
export interface QuitEvent { id: string; quitId: string; type: 'urge' | 'slip' | 'check'; at: string; trigger?: string; strength?: number; helped?: string; amount?: number }
export const quitCheckId = (quitId: string, day: string) => `check:${quitId}:${day}`;

export interface QuitKindInfo { label: string; unit?: string; /** Suspender de golpe puede ser peligroso. */ risky?: boolean; triggers: string[]; tip: string }
const COMMON = ['Estrés', 'Aburrimiento', 'Tristeza', 'Enojo'];
export const QUIT_KINDS: Record<QuitKind, QuitKindInfo> = {
  cigarettes: { label: 'Cigarro', unit: 'cigarros', triggers: ['Café', 'Después de comer', 'Con amistades', 'Alcohol', ...COMMON], tip: 'La terapia con nicotina y el apoyo profesional aumentan tus probabilidades. Pregunta en tu centro de salud.' },
  vape: { label: 'Vapeador', unit: 'veces', triggers: ['En la pantalla', 'Con amistades', 'Al despertar', 'Al manejar', ...COMMON], tip: 'Guárdalo lejos o deshazte de él hoy. Lo que no está a la mano se usa menos.' },
  alcohol: { label: 'Alcohol', unit: 'copas', risky: true, triggers: ['Fiestas', 'Fin de semana', 'Al llegar a casa', 'Con amistades', ...COMMON], tip: 'Decide antes de salir qué vas a tomar en su lugar y cómo regresas a casa.' },
  cannabis: { label: 'Marihuana', unit: 'veces', triggers: ['Antes de dormir', 'Con amistades', 'Estar en casa', ...COMMON], tip: 'El sueño puede empeorar los primeros días. Suele mejorar con las semanas.' },
  pills: { label: 'Medicamentos', unit: 'dosis', risky: true, triggers: ['Dolor', 'Insomnio', 'Ansiedad', ...COMMON], tip: 'La dosis se baja con quien te la recetó, poco a poco.' },
  drugs: { label: 'Otra sustancia', unit: 'veces', risky: true, triggers: ['Fiestas', 'Con ciertas personas', 'Al tener dinero', ...COMMON], tip: 'Esto se logra mejor con ayuda. Una llamada gratuita puede ser el primer paso.' },
  gambling: { label: 'Apuestas', unit: 'veces', triggers: ['Al cobrar', 'Partidos', 'Al perder dinero', 'De noche', ...COMMON], tip: 'Pide la autoexclusión en los sitios que usas y deja tus tarjetas fuera de la aplicación.' },
  porn: { label: 'Pornografía', unit: 'veces', triggers: ['De noche', 'Al estar a solas', 'Redes sociales', ...COMMON], tip: 'Deja el teléfono fuera del cuarto y activa el filtro de contenido en Tiempo en pantalla.' },
  phone: { label: 'Redes y teléfono', unit: 'horas', triggers: ['Al despertar', 'En la cama', 'En el baño', 'Al esperar', ...COMMON], tip: 'Saca las aplicaciones de tu pantalla de inicio y apaga sus avisos.' },
  sugar: { label: 'Azúcar y refrescos', unit: 'porciones', triggers: ['Después de comer', 'Media tarde', 'Al ver la tele', ...COMMON], tip: 'No compres para tener en casa. Es más fácil decidir una vez en el súper.' },
  caffeine: { label: 'Cafeína', unit: 'tazas', triggers: ['Al despertar', 'En el trabajo', 'Media tarde', 'Sueño'], tip: 'Baja una taza cada pocos días: así duele menos la cabeza.' },
  shopping: { label: 'Compras impulsivas', unit: 'compras', triggers: ['Ofertas', 'Redes sociales', 'Al cobrar', 'De noche', ...COMMON], tip: 'Espera 24 horas antes de pagar y borra tus tarjetas guardadas.' },
  games: { label: 'Videojuegos', unit: 'horas', triggers: ['Al llegar a casa', 'De noche', 'Con amistades', ...COMMON], tip: 'Pon una alarma antes de empezar, no mientras juegas.' },
  other: { label: 'Otra cosa', unit: 'veces', triggers: ['De noche', 'Con amistades', ...COMMON], tip: 'Haz que empezar sea incómodo: más lejos, más pasos, menos a la mano.' },
};
/** Lo que se puede hacer mientras bajan las ganas. */
export const QUIT_ACTIONS = ['Caminar', 'Tomar agua', 'Respirar', 'Hablar con alguien', 'Darme un baño', 'Salir de ahí', 'Masticar algo', 'Escribir'];
export const URGE_SECONDS = 180;

export const QUIT_MILESTONES = [1, 3, 7, 14, 30, 60, 90, 180, 365, 730];
/** Beneficios publicados por la OMS para quien deja de fumar. Sólo aplican al cigarro. */
export const SMOKE_FREE: Array<{ hours: number; when: string; text: string }> = [
  { hours: 1 / 3, when: '20 minutos', text: 'Bajan tu frecuencia cardiaca y tu presión.' },
  { hours: 12, when: '12 horas', text: 'El monóxido de carbono en tu sangre vuelve a lo normal.' },
  { hours: 24 * 84, when: '12 semanas', text: 'Mejoran tu circulación y tus pulmones.' },
  { hours: 24 * 270, when: '9 meses', text: 'Disminuyen la tos y la falta de aire.' },
  { hours: 24 * 365, when: '1 año', text: 'Tu riesgo de enfermedad coronaria es cerca de la mitad que el de quien fuma.' },
  { hours: 24 * 3_650, when: '10 años', text: 'Tu riesgo de morir por cáncer de pulmón baja a cerca de la mitad.' },
];

export type HelpRegion = 'MX' | 'US' | null;
export interface HelpLine { name: string; phone: string; detail: string }
const MX_ZONES = /^America\/(Mexico_City|Monterrey|Merida|Cancun|Chihuahua|Ciudad_Juarez|Ojinaga|Matamoros|Mazatlan|Hermosillo|Bahia_Banderas|Tijuana)$/;
const US_ZONES = /^(America\/(New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Nome|Adak|Metlakatla|Yakutat|Menominee|Puerto_Rico|(Indiana|Kentucky|North_Dakota)\/\w+)|Pacific\/Honolulu)$/;
export const helpRegion = (timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): HelpRegion => MX_ZONES.test(timeZone) ? 'MX' : US_ZONES.test(timeZone) ? 'US' : null;
export const HELP_LINES: Record<'MX' | 'US', HelpLine[]> = {
  MX: [{ name: 'Línea de la Vida', phone: '8009112000', detail: 'Adicciones y crisis emocional. Gratis, las 24 horas.' }, { name: 'Emergencias', phone: '911', detail: 'Si tu vida o la de alguien corre peligro.' }],
  US: [{ name: 'SAMHSA', phone: '18006624357', detail: 'Adicciones, en inglés y español. Gratis, las 24 horas.' }, { name: 'Línea 988', phone: '988', detail: 'Crisis emocional, por llamada o mensaje, las 24 horas.' }, { name: 'Emergencias', phone: '911', detail: 'Si tu vida o la de alguien corre peligro.' }],
};

export interface QuitStats {
  started: boolean; /** Desde el inicio o el último tropiezo. */ since: Date; days: number;
  /** Días sin consumo (o dentro del límite) desde que empezó: un tropiezo no los borra. */
  goodDays: number; totalDays: number; best: number; saved: number; resisted: number;
  /** Hora con más ganas y tropiezos, si ya hay suficientes. */
  riskHour: number | null; topTrigger: string | null; topHelp: string | null;
  checked: boolean; nextMilestone: number | null;
}
const DAY = 86_400_000;
const most = (values: Array<string | undefined>, least: number) => {
  const counts = new Map<string, number>();
  values.forEach((value) => { if (value) counts.set(value, (counts.get(value) ?? 0) + 1); });
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= least ? top[0] : null;
};
const daysBetween = (from: Date, to: Date) => Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / DAY);

export function quitStats(quit: Quit, events: QuitEvent[], now = new Date()): QuitStats {
  const mine = events.filter(({ quitId, at }) => quitId === quit.id && at <= now.toISOString());
  const start = new Date(quit.startAt);
  const started = start <= now;
  const totalDays = started ? daysBetween(start, now) + 1 : 0;
  const first = localDateKey(start);
  const over = ({ type, amount }: QuitEvent) => type === 'slip' ? quit.mode === 'quit' : type === 'check' && (amount ?? 0) > (quit.mode === 'reduce' ? quit.limitPerDay ?? 0 : 0);
  // Varios tropiezos el mismo día cuentan como un día.
  const bad = [...new Set(mine.filter(over).map(({ at }) => localDateKey(new Date(at))))].filter((day) => day >= first).sort();
  const lastSlip = mine.filter(over).map(({ at }) => at).filter((at) => at >= quit.startAt).sort().at(-1);
  const since = lastSlip ? new Date(lastSlip) : start;
  const marks = [start, ...bad.map((day) => new Date(`${day}T12:00:00`))];
  const best = started ? Math.max(0, ...marks.map((mark, index) => daysBetween(mark, marks[index + 1] ?? now) - (index && marks[index + 1] ? 1 : 0))) : 0;
  const goodDays = Math.max(0, totalDays - bad.length);
  const lapsed = Math.max(0, goodDays - (bad.includes(localDateKey(now)) ? 0 : 1));
  const share = quit.mode === 'quit' || !quit.usualPerDay ? 1 : Math.max(0, 1 - (quit.limitPerDay ?? 0) / quit.usualPerDay);
  const moments = mine.filter(({ type }) => type !== 'check');
  const hours = moments.map(({ at }) => new Date(at).getHours());
  const near = Array.from({ length: 24 }, (_, hour) => hours.filter((item) => Math.min(Math.abs(item - hour), 24 - Math.abs(item - hour)) <= 1).length);
  const peak = Math.max(...near);
  const days = started ? Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY)) : 0;
  return {
    started, since, days, goodDays, totalDays, best, saved: Math.round(lapsed * (quit.costPerDay ?? 0) * share), resisted: mine.filter(({ type }) => type === 'urge').length,
    // Con pocas marcas sería adivinar.
    riskHour: hours.length >= 4 && peak >= 3 && peak / hours.length >= .35 ? near.indexOf(peak) : null,
    topTrigger: most(moments.map(({ trigger }) => trigger), 2), topHelp: most(mine.filter(({ type }) => type === 'urge').map(({ helped }) => helped), 2),
    checked: mine.some(({ type, at }) => type === 'check' && localDateKey(new Date(at)) === localDateKey(now)),
    nextMilestone: QUIT_MILESTONES.find((milestone) => milestone > days) ?? null,
  };
}
export const quitName = (quit: Pick<Quit, 'kind' | 'name'>) => quit.name || QUIT_KINDS[quit.kind].label;
/** El plan que la persona escribió para eso que le está pasando. */
export const planFor = (quit: Quit, trigger?: string) => quit.plans.find((plan) => plan.trigger === trigger) ?? null;
