/** Calendarios de otras tradiciones. Los lunares dependen del país y de la comunidad: la pantalla siempre lo dice. */
import type { Feast } from './liturgy';
export type Faith = 'judio' | 'islam' | 'budista' | 'hindu';

const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

// ---------- Calendario hebreo, aritmético y fijo desde hace siglos ----------
export const HEBREW_MONTHS = ['Tishrei', 'Jeshván', 'Kislev', 'Tevet', 'Shevat', 'Adar I', 'Adar', 'Nisán', 'Iyar', 'Siván', 'Tamuz', 'Av', 'Elul'];
export const hebrewLeap = (year: number) => (7 * year + 1) % 19 < 7;
const elapsed = (year: number) => {
  const months = Math.floor((235 * year - 234) / 19);
  const day = months * 29 + Math.floor((12_084 + 13_753 * months) / 25_920);
  return (3 * (day + 1)) % 7 < 3 ? day + 1 : day;
};
/** 1 de Tishrei de un año hebreo. */
export function hebrewNewYear(year: number): number {
  const before = elapsed(year - 1), now = elapsed(year), next = elapsed(year + 1);
  return (now + (next - now === 356 ? 2 : now - before === 382 ? 1 : 0) - 2_092_590) * DAY;
}
function hebrewLengths(year: number): number[] {
  const days = (hebrewNewYear(year + 1) - hebrewNewYear(year)) / DAY;
  return [30, days % 10 === 5 ? 30 : 29, days % 10 === 3 ? 29 : 30, 29, 30, hebrewLeap(year) ? 30 : 0, 29, 30, 29, 30, 29, 30, 29];
}
export function hebrewDate(day: string): { year: number; month: number; day: number; name: string } {
  const time = utc(day);
  let year = Number(day.slice(0, 4)) + 3_761;
  if (hebrewNewYear(year) > time) year -= 1;
  let rest = (time - hebrewNewYear(year)) / DAY;
  const lengths = hebrewLengths(year);
  let month = 0;
  while (rest >= lengths[month]!) { rest -= lengths[month]!; month += 1; }
  return { year, month, day: rest + 1, name: month === 6 && hebrewLeap(year) ? 'Adar II' : HEBREW_MONTHS[month]! };
}
const hebrewTime = (year: number, month: number, day: number) => hebrewNewYear(year) + (hebrewLengths(year).slice(0, month).reduce((sum, length) => sum + length, 0) + day - 1) * DAY;
const JEWISH: Array<[month: number, day: number, name: string]> = [
  [0, 1, 'Rosh Hashaná'], [0, 10, 'Yom Kipur'], [0, 15, 'Sucot'], [0, 22, 'Sheminí Atzéret'], [2, 25, 'Janucá'], [4, 15, 'Tu Bishvat'], [6, 14, 'Purim'], [7, 15, 'Pésaj'], [8, 18, 'Lag Baómer'], [9, 6, 'Shavuot'], [11, 9, 'Tishá Beav'],
];

// ---------- Calendario islámico: Umm al-Qura, el que trae el sistema ----------
export const ISLAMIC_MONTHS = ['Muharram', 'Safar', 'Rabí al-Áwal', 'Rabí az-Zani', 'Yumada al-Ula', 'Yumada az-Zania', 'Rayab', 'Shaabán', 'Ramadán', 'Shawal', 'Dul-Qaada', 'Dul-Hiyya'];
let islamicFormat: Intl.DateTimeFormat | null = null;
export function islamicDate(day: string): { year: number; month: number; day: number; name: string } | null {
  islamicFormat ??= new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
  if (!islamicFormat.resolvedOptions().calendar.startsWith('islamic')) return null;
  const part = Object.fromEntries(islamicFormat.formatToParts(new Date(utc(day))).map(({ type, value }) => [type, parseInt(value, 10)]));
  return { year: part.year!, month: part.month! - 1, day: part.day!, name: ISLAMIC_MONTHS[part.month! - 1]! };
}
const MUSLIM: Array<[month: number, day: number, name: string]> = [
  [0, 1, 'Año nuevo islámico'], [0, 10, 'Ashura'], [2, 12, 'Máulid, nacimiento del Profeta'], [6, 27, 'Isrá y Mirach'], [8, 1, 'Empieza Ramadán'], [8, 27, 'Noche 27 de Ramadán'], [9, 1, 'Eid al-Fitr'], [11, 9, 'Día de Arafat'], [11, 10, 'Eid al-Adha'],
];

// ---------- Tablas verificadas: sólo los años que se consultaron ----------
/** Budismo: luna llena según el calendario tailandés (handfulofleaves.life, 2027) y fechas fijas de Japón. */
const BUDDHIST: Array<[string, string]> = [['2027-02-21', 'Magha Puja'], ['2027-05-20', 'Vesak'], ['2027-07-18', 'Asalha Puja'], ['2027-07-19', 'Empieza el retiro de lluvias (Vassa)'], ['2027-08-16', 'Ullambana']];
/** Hinduismo: fechas de la India (samvat.in, 2027 y 2028; las nacionales, cotejadas con listas oficiales). */
const HINDU: Array<[string, string]> = [
  ['2027-01-15', 'Makar Sankranti'], ['2027-02-11', 'Vasant Panchami'], ['2027-03-06', 'Maha Shivaratri'], ['2027-03-22', 'Holi'], ['2027-04-15', 'Rama Navami'], ['2027-04-20', 'Hanuman Jayanti'], ['2027-07-18', 'Guru Purnima'], ['2027-08-17', 'Raksha Bandhan'], ['2027-08-25', 'Krishna Janmashtami'], ['2027-09-04', 'Ganesh Chaturthi'], ['2027-09-30', 'Empieza Navaratri'], ['2027-10-09', 'Dussehra'], ['2027-10-29', 'Diwali'], ['2027-12-09', 'Gita Jayanti'],
  ['2028-01-15', 'Makar Sankranti'], ['2028-01-31', 'Vasant Panchami'], ['2028-02-23', 'Maha Shivaratri'], ['2028-03-11', 'Holi'], ['2028-04-03', 'Rama Navami'], ['2028-04-09', 'Hanuman Jayanti'], ['2028-07-06', 'Guru Purnima'], ['2028-08-05', 'Raksha Bandhan'], ['2028-08-13', 'Krishna Janmashtami'], ['2028-08-23', 'Ganesh Chaturthi'], ['2028-09-19', 'Empieza Navaratri'], ['2028-09-27', 'Dussehra'], ['2028-10-17', 'Diwali'], ['2028-11-27', 'Gita Jayanti'],
];

export function faithFeasts(year: number, faith: Faith): Feast[] {
  const list: Feast[] = [];
  if (faith === 'judio') {
    for (const hebrew of [year + 3_760, year + 3_761]) for (const [month, day, name] of JEWISH) {
      let time = hebrewTime(hebrew, month, day);
      // El ayuno del 9 de Av no se hace en Shabat: pasa al domingo.
      if (month === 11 && new Date(time).getUTCDay() === 6) time += DAY;
      list.push({ day: iso(time), name });
    }
  } else if (faith === 'islam') {
    for (let time = Date.UTC(year, 0, 1); time < Date.UTC(year + 1, 0, 1); time += DAY) {
      const date = islamicDate(iso(time));
      const feast = date && MUSLIM.find(([month, day]) => month === date.month && day === date.day);
      if (feast) list.push({ day: iso(time), name: feast[2] });
    }
  } else if (faith === 'budista') {
    list.push({ day: `${year}-02-15`, name: 'Día del Nirvana (Japón)' }, { day: `${year}-04-08`, name: 'Nacimiento de Buda (Japón)' }, { day: `${year}-12-08`, name: 'Día del Despertar (Japón)' }, ...BUDDHIST.map(([day, name]) => ({ day, name })));
  } else list.push(...HINDU.map(([day, name]) => ({ day, name })));
  return list.filter((feast) => feast.day.startsWith(`${year}-`)).sort((a, b) => a.day.localeCompare(b.day));
}
export const upcomingFaith = (day: string, faith: Faith, count = 5): Feast[] => {
  const year = Number(day.slice(0, 4));
  return [...faithFeasts(year, faith), ...faithFeasts(year + 1, faith)].filter((feast) => feast.day >= day).slice(0, count);
};
