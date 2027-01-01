/** Calendario cristiano calculado: tiempos del año y fiestas principales, con el calendario de México. */
export type Season = 'adviento' | 'navidad' | 'cuaresma' | 'triduo' | 'pascua' | 'ordinario';
export type Church = 'catolico' | 'cristiano';
export interface Feast { day: string; name: string }

const DAY = 86_400_000;
const at = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const weekday = (time: number) => new Date(time).getUTCDay();

/** Domingo de Pascua (cómputo gregoriano). */
export function easter(year: number): number {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return at(year, month, ((h + l - 7 * m + 114) % 31) + 1);
}
/** Primer domingo de Adviento: cuatro domingos antes de Navidad. */
const advent = (year: number) => { const christmas = at(year, 12, 25); return christmas - (weekday(christmas) || 7) * DAY - 21 * DAY; };
/** En México, Epifanía es el domingo entre el 2 y el 8 de enero; el Bautismo, el domingo siguiente (o el lunes si Epifanía cae 7 u 8). */
const epiphany = (year: number) => { const second = at(year, 1, 2); return second + ((7 - weekday(second)) % 7) * DAY; };
const baptism = (year: number) => epiphany(year) + (new Date(epiphany(year)).getUTCDate() >= 7 ? 1 : 7) * DAY;

export function season(day: string): Season {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const time = at(year, month, date);
  const pasch = easter(year);
  if (time <= baptism(year) || time >= at(year, 12, 25)) return 'navidad';
  if (time >= advent(year)) return 'adviento';
  if (time >= pasch - 46 * DAY && time < pasch - 3 * DAY) return 'cuaresma';
  if (time >= pasch - 3 * DAY && time < pasch) return 'triduo';
  if (time >= pasch && time <= pasch + 49 * DAY) return 'pascua';
  return 'ordinario';
}

export const SEASONS: Record<Season, { name: string; color: string; about: string }> = {
  adviento: { name: 'Adviento', color: '#7d5ba6', about: 'Tiempo de espera y preparación para la Navidad.' },
  navidad: { name: 'Navidad', color: '#c9a227', about: 'Se celebra el nacimiento de Jesús.' },
  cuaresma: { name: 'Cuaresma', color: '#6b4e8c', about: 'Cuarenta días de conversión, oración y generosidad antes de la Pascua.' },
  triduo: { name: 'Triduo Pascual', color: '#b3362c', about: 'Del Jueves Santo a la Resurrección: la pasión y muerte de Jesús.' },
  pascua: { name: 'Pascua', color: '#c9a227', about: 'Cincuenta días que celebran la Resurrección, hasta Pentecostés.' },
  ordinario: { name: 'Tiempo ordinario', color: '#3f7d54', about: 'La vida y las enseñanzas de Jesús, semana a semana.' },
};

/** Fiestas de un año, en orden. Las evangélicas y protestantes varían: sólo van las que casi todas comparten. */
export function feasts(year: number, church: Church): Feast[] {
  const pasch = easter(year);
  const shared: Array<[number, string]> = [
    [pasch - 7 * DAY, 'Domingo de Ramos'], [pasch - 3 * DAY, 'Jueves Santo'], [pasch - 2 * DAY, 'Viernes Santo'], [pasch, 'Domingo de Resurrección'],
    [pasch + 42 * DAY, 'La Ascensión'], [pasch + 49 * DAY, 'Pentecostés'], [advent(year), 'Primer domingo de Adviento'], [at(year, 12, 25), 'Navidad'],
  ];
  const catholic: Array<[number, string]> = [
    [at(year, 1, 1), 'Santa María, Madre de Dios'], [epiphany(year), 'La Epifanía del Señor'], [baptism(year), 'El Bautismo del Señor'], [at(year, 2, 2), 'La Presentación del Señor'], [pasch - 46 * DAY, 'Miércoles de Ceniza'], [pasch - DAY, 'Sábado Santo'],
    [pasch + 56 * DAY, 'La Santísima Trinidad'], [pasch + 60 * DAY, 'Corpus Christi'], [pasch + 68 * DAY, 'El Sagrado Corazón'],
    [at(year, 6, 24), 'Natividad de san Juan Bautista'], [at(year, 6, 29), 'San Pedro y san Pablo'], [at(year, 8, 6), 'La Transfiguración'], [at(year, 8, 15), 'La Asunción de la Virgen'],
    [at(year, 9, 14), 'La Exaltación de la Cruz'], [at(year, 11, 1), 'Todos los Santos'], [at(year, 11, 2), 'Fieles Difuntos'], [advent(year) - 7 * DAY, 'Cristo Rey'], // Si cae en domingo de Adviento pasa al lunes.
    [at(year, 12, 8) + (weekday(at(year, 12, 8)) === 0 ? DAY : 0), 'La Inmaculada Concepción'], [at(year, 12, 12), 'Nuestra Señora de Guadalupe'],
  ];
  // Las que caen en Semana Santa o en la octava de Pascua se trasladan cada año: se omiten antes que adivinar.
  for (const [time, name] of [[at(year, 3, 19), 'San José'], [at(year, 3, 25), 'La Anunciación']] as const) {
    if (time < pasch - 7 * DAY || time > pasch + 7 * DAY) catholic.push([time, name]);
  }
  return [...shared, ...(church === 'catolico' ? catholic : [])].sort((a, b) => a[0] - b[0]).map(([time, name]) => ({ day: iso(time), name }));
}
export const upcomingFeasts = (day: string, church: Church, count = 5): Feast[] => {
  const year = Number(day.slice(0, 4));
  return [...feasts(year, church), ...feasts(year + 1, church)].filter((feast) => feast.day >= day).slice(0, count);
};
