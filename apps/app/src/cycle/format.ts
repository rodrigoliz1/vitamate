import { CATEGORIES, dayHasLog, EVENT_KINDS, FLOWS, markName, SCALES, t, translate, uiLocale, type CategoryId, type CycleDay, type CycleEvent, type CycleSettings, type CycleView, type Forecast, type Scale } from '@vitamate/domain';

const dateOf = (key: string) => new Date(`${key}T12:00:00`);
export const shortDay = (key: string) => dateOf(key).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
export const fullDay = (key: string) => dateOf(key).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
export const longDay = (key: string) => dateOf(key).toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (letter) => letter.toUpperCase());
export const monthName = (month: string) => dateOf(`${month}-01`).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' }).replace(/^./, (letter) => letter.toUpperCase());
export const weekdayOf = (key: string, style: 'short' | 'narrow' = 'short') => dateOf(key).toLocaleDateString(uiLocale(), { weekday: style });
/** «del 3 al 7 ene»: siempre un rango, nunca un día exacto. */
export const rangeText = ({ from, to }: Pick<Forecast, 'from' | 'to'>) => t`del ${from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8))) : shortDay(from)} al ${shortDay(to)}`;
export const daysText = (count: number) => count === 1 ? translate('1 día') : t`${count} días`;
export const CONFIDENCE = { good: 'Tus ciclos son parecidos', fair: 'Estimación con pocos ciclos', low: 'Poca certeza todavía' } as const;

/** De dónde sale la proyección, en una frase: cambia conforme hay más datos suyos. */
export function basisText({ length, own, assumed, observed, skipped }: CycleView): string {
  if (length === null) return '';
  const base = observed ? t`Usamos la ovulación que registraste, alrededor del ${shortDay(observed)}, y tus ciclos.`
    : own >= 3 ? t`Sale de tus últimos ${Math.min(6, own)} ciclos: el tuyo dura unos ${length} días. Los más recientes pesan más.`
    : own ? t`Combina tus primeros ciclos con lo que nos dijiste o lo típico a tu edad: unos ${length} días.`
    : assumed ? t`Partimos de ${length} días, lo típico a tu edad, porque todavía no sabemos cuánto dura tu ciclo.` : t`Partimos de los ${length} días que nos dijiste.`;
  return skipped ? `${base} ${translate('Parece que faltó anotar un periodo, así que seguimos la cuenta desde el último.')}` : base;
}

/** Lo anotado ese día, en palabras. */
export function daySummary(day: CycleDay | undefined, settings: CycleSettings | null): string[] {
  if (!day || !dayHasLog(day)) return [];
  const level = (mark: string, value: number) => { const name = translate(markName(mark, settings)); return value > 1 ? `${name} ${value}/3` : name; };
  const order = Object.keys(CATEGORIES) as CategoryId[];
  const place = (mark: string) => { const index = order.findIndex((id) => Object.hasOwn(CATEGORIES[id].options, mark)); return index < 0 ? 99 : index; };
  return [
    ...(day.flow ? [t`Sangrado: ${translate(FLOWS[day.flow]).toLowerCase()}`] : []),
    ...Object.entries(day.marks).sort(([a], [b]) => place(a) - place(b)).map(([mark, value]) => level(mark, value)),
    ...(Object.entries(day.scales) as Array<[Scale, number]>).map(([scale, value]) => `${translate(SCALES[scale].name)} ${value}/5`),
    ...(day.bbt !== undefined ? [`${day.bbt.toFixed(2)} °C`] : []), ...(day.note ? [translate('Nota')] : []),
  ];
}
export const eventTitle = (event: CycleEvent) => event.title || translate(EVENT_KINDS[event.kind]);
