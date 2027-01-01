import { useMemo } from 'react';
import { dateText, translate, uiLocale } from '@vitamate/domain';
import { RUN_SPORTS, type RunSportId } from '@vitamate/domain/run';
import { useUnits } from '../state/units';

export const MILE = 1_609.344;
export const beats = (value: number): string => `${Math.round(value)} ${translate('ppm')}`;
/** Pasos por minuto a pie; vueltas de pedal en la bici. */
export const cadence = (value: number, foot: boolean): string => `${Math.round(value)} ${foot ? translate('pasos/min') : 'rpm'}`;
const two = (value: number) => String(value).padStart(2, '0');
/** 1:02:33 · 28:04 */
export function clock(seconds: number): string {
  const all = Math.max(0, Math.floor(seconds + 1e-6)), h = Math.floor(all / 3_600), m = Math.floor(all / 60) % 60;
  return h ? `${h}:${two(m)}:${two(all % 60)}` : `${m}:${two(all % 60)}`;
}
/** 3 h 20 min, para sumas largas. */
export function longTime(seconds: number): string { const minutes = Math.round(seconds / 60), h = Math.floor(minutes / 60); return h ? `${h} h${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`; }
const number = (value: number, digits: number) => value.toLocaleString(uiLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

export interface RunFormat {
  miles: boolean; unit: string; /** Metros de un tramo: kilómetro o milla. */ size: number;
  distance(meters: number, digits?: number): string; /** Con su unidad. */ far(meters: number, digits?: number): string;
  pace(perKm: number | null | undefined): string; paceUnit: string; speed(mps: number | null | undefined): string; speedUnit: string;
  /** Ritmo a pie, velocidad en bicicleta, con su unidad. */
  rate(sport: RunSportId, perKm: number | null | undefined): string;
  climb(meters: number | null | undefined): string; short(meters: number): string; /** Un tramo: en metros si no llega al kilómetro. */ stretch(meters: number): string;
}
export function runFormat(miles: boolean): RunFormat {
  const size = miles ? MILE : 1_000, unit = miles ? 'mi' : 'km';
  const self: RunFormat = {
    miles, unit, size, paceUnit: `/${unit}`, speedUnit: miles ? 'mph' : 'km/h',
    distance: (meters, digits = meters >= 100 * size ? 1 : 2) => number(Math.floor(meters / size * 10 ** digits + 1e-6) / 10 ** digits, digits),
    far: (meters, digits) => `${self.distance(meters, digits)} ${unit}`,
    pace: (perKm) => perKm && Number.isFinite(perKm) && perKm < 3_600 ? clock(Math.round(perKm * size / 1_000)) : '--',
    speed: (mps) => mps && Number.isFinite(mps) ? number(mps * 3_600 / size, 1) : '--',
    rate: (sport, perKm) => RUN_SPORTS[sport].pace ? `${self.pace(perKm)} ${self.paceUnit}` : `${self.speed(perKm ? 1_000 / perKm : null)} ${self.speedUnit}`,
    climb: (meters) => meters === null || meters === undefined ? '--' : miles ? `${Math.round(meters * 3.28084).toLocaleString(uiLocale())} ft` : `${Math.round(meters).toLocaleString(uiLocale())} m`,
    stretch: (meters) => !miles && meters < 1_000 ? `${Math.round(meters)} m` : self.far(meters),
    short: (meters) => meters < size * .2 ? miles ? `${Math.max(0, Math.round(meters * 3.28084 / 10) * 10)} ft` : `${Math.max(0, Math.round(meters / 10) * 10)} m` : self.far(meters, 1),
  };
  return self;
}
export const useMiles = (): boolean => useUnits().height === 'ft';
export function useFormat(): RunFormat { const miles = useMiles(); return useMemo(() => runFormat(miles), [miles]); }

export const shortDate = (at: string): string => dateText(new Date(at), { day: 'numeric', month: 'short', ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }, uiLocale());
export const dayText = (day: string, options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string => dateText(new Date(`${day}T12:00:00`), options, uiLocale());
export const hourText = (at: string): string => new Intl.DateTimeFormat(uiLocale(), { hour: 'numeric', minute: '2-digit' }).format(new Date(at));
export const sportName = (sport: RunSportId): string => translate(RUN_SPORTS[sport].name);
/** Como la gente lo diría al abrir su lista: «Carrera de la mañana». */
export function usualTitle(sport: RunSportId, at: number): string {
  const hour = new Date(at).getHours(), when = hour < 5 ? 3 : hour < 12 ? 0 : hour < 19 ? 1 : 2;
  const names: Record<RunSportId, [string, string, string, string]> = {
    run: ['Carrera de la mañana', 'Carrera de la tarde', 'Carrera de la noche', 'Carrera de madrugada'], track: ['Pista en la mañana', 'Pista en la tarde', 'Pista en la noche', 'Pista de madrugada'], trail: ['Trail de la mañana', 'Trail de la tarde', 'Trail de la noche', 'Trail de madrugada'],
    walk: ['Caminata de la mañana', 'Caminata de la tarde', 'Caminata de la noche', 'Caminata de madrugada'], hike: ['Senderismo de la mañana', 'Senderismo de la tarde', 'Senderismo de la noche', 'Senderismo de madrugada'], ride: ['Rodada de la mañana', 'Rodada de la tarde', 'Rodada de la noche', 'Rodada de madrugada'],
    treadmill: ['Caminadora de la mañana', 'Caminadora de la tarde', 'Caminadora de la noche', 'Caminadora de madrugada'], indoor_ride: ['Bici fija de la mañana', 'Bici fija de la tarde', 'Bici fija de la noche', 'Bici fija de madrugada'],
  };
  return translate(names[sport][when]);
}
/** «25:30», «1:02:00» o «45» (minutos) a segundos. */
export function readClock(text: string): number | null {
  const parts = text.trim().split(':').map((part) => part.trim());
  if (!parts.length || parts.length > 3 || parts.some((part) => !/^\d{1,3}$/.test(part))) return null;
  const values = parts.map(Number);
  if (parts.length === 1) return values[0]! * 60;
  if (values.slice(1).some((value) => value > 59)) return null;
  return values.reduce((sum, value) => sum * 60 + value, 0);
}
export const readNumber = (text: string): number | null => { const value = Number(text.trim().replace(',', '.')); return text.trim() && Number.isFinite(value) ? value : null; };
