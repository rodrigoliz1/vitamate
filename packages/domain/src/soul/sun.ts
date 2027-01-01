/** Sol, horas de oración y dirección de La Meca: se calcula en el teléfono, sin mandar la ubicación a nadie. */
export interface Place { lat: number; lng: number }
export const PRAYER_METHODS = {
  mwl: { name: 'Liga Mundial Islámica', fajr: 18, isha: 17 },
  isna: { name: 'ISNA (Norteamérica)', fajr: 15, isha: 15 },
  egipto: { name: 'Autoridad egipcia', fajr: 19.5, isha: 17.5 },
  karachi: { name: 'Universidad de Karachi', fajr: 18, isha: 18 },
} as const;
export type PrayerMethod = keyof typeof PRAYER_METHODS;

const RAD = Math.PI / 180;
const sin = (deg: number) => Math.sin(deg * RAD), cos = (deg: number) => Math.cos(deg * RAD), tan = (deg: number) => Math.tan(deg * RAD);
const asin = (x: number) => Math.asin(x) / RAD, acos = (x: number) => Math.acos(x) / RAD;

/** Posición del sol al mediodía local; basta para minutos de precisión. */
function solar(day: string, { lat, lng }: Place) {
  const midnight = Date.parse(`${day}T00:00:00Z`);
  const d = (midnight - Date.UTC(2000, 0, 1, 12)) / 86_400_000 + 0.5 - lng / 360;
  const g = 357.529 + 0.98560028 * d, q = 280.459 + 0.98564736 * d, l = q + 1.915 * sin(g) + 0.02 * sin(2 * g), e = 23.439 - 0.00000036 * d;
  const declination = asin(sin(e) * sin(l));
  const ascension = Math.atan2(cos(e) * sin(l), cos(l)) / RAD;
  const equation = ((((q - ascension) % 360) + 540) % 360 - 180) / 15;
  const noon = 12 - lng / 15 - equation;
  /** Horas entre el mediodía y el momento en que el sol está a esa altura; null si ese día no llega. */
  const arc = (altitude: number) => { const x = (sin(altitude) - sin(lat) * sin(declination)) / (cos(lat) * cos(declination)); return Math.abs(x) > 1 ? null : acos(x) / 15; };
  const at = (hours: number | null) => hours === null ? null : new Date(midnight + hours * 3_600_000);
  const after = (altitude: number) => { const span = arc(altitude); return at(span === null ? null : noon + span); };
  const before = (altitude: number) => { const span = arc(altitude); return at(span === null ? null : noon - span); };
  return { declination, noon: at(noon), after, before };
}
export const sunset = (day: string, place: Place): Date | null => solar(day, place).after(-0.833);

export interface PrayerTime { id: 'fajr' | 'sol' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'; name: string; at: Date | null }
export function prayerTimes(day: string, place: Place, method: PrayerMethod = 'mwl', hanafi = false): PrayerTime[] {
  const sun = solar(day, place);
  const angles = PRAYER_METHODS[method];
  const asr = Math.atan(1 / ((hanafi ? 2 : 1) + tan(Math.abs(place.lat - sun.declination)))) / RAD;
  return [
    { id: 'fajr', name: 'Fáyer (alba)', at: sun.before(-angles.fajr) }, { id: 'sol', name: 'Salida del sol', at: sun.before(-0.833) },
    { id: 'dhuhr', name: 'Dúhur (mediodía)', at: sun.noon }, { id: 'asr', name: 'Áser (tarde)', at: sun.after(asr) },
    { id: 'maghrib', name: 'Mágrib (ocaso)', at: sun.after(-0.833) }, { id: 'isha', name: 'Isha (noche)', at: sun.after(-angles.isha) },
  ];
}
/** Grados desde el norte verdadero, en el sentido del reloj. */
export function qibla({ lat, lng }: Place): number {
  const to = { lat: 21.4225, lng: 39.8262 }, delta = to.lng - lng;
  return (Math.atan2(sin(delta), cos(lat) * tan(to.lat) - sin(lat) * cos(delta)) / RAD + 360) % 360;
}
/** Shabat: velas 18 minutos antes de la puesta del viernes; termina con el sol 8.5° bajo el horizonte el sábado. */
export function shabbat(day: string, place: Place): { candles: Date | null; ends: Date | null } {
  const time = Date.parse(`${day}T00:00:00Z`), week = new Date(time).getUTCDay();
  const friday = time + ((week === 6 ? -1 : 5 - week) * 86_400_000);
  const iso = (value: number) => new Date(value).toISOString().slice(0, 10);
  const down = sunset(iso(friday), place);
  return { candles: down && new Date(down.getTime() - 18 * 60_000), ends: solar(iso(friday + 86_400_000), place).after(-8.5) };
}
