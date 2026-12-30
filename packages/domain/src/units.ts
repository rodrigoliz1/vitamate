import { translate } from './i18n.js';
/**
 * Todo se guarda en métrico (kg, g, ml, cm). Estas funciones solo traducen al
 * mostrar o capturar, para que cambiar de unidades nunca altere el historial.
 */
export type WeightUnit = 'kg' | 'lb';
export type FoodUnit = 'g' | 'oz';
export type VolumeUnit = 'ml' | 'floz';
export type HeightUnit = 'cm' | 'ft';

export interface MeasurementUnits {
  weight: WeightUnit;
  food: FoodUnit;
  volume: VolumeUnit;
  height: HeightUnit;
}

export const METRIC_UNITS: MeasurementUnits = { weight: 'kg', food: 'g', volume: 'ml', height: 'cm' };
export const IMPERIAL_UNITS: MeasurementUnits = { weight: 'lb', food: 'oz', volume: 'floz', height: 'ft' };

const KG_PER_LB = 0.45359237;
const G_PER_OZ = 28.349523125;
const ML_PER_FLOZ = 29.5735295625;
const CM_PER_INCH = 2.54;

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
const nearest = (value: number, step: number) => round(Math.round(value / step) * step, 3);

/** Acepta coma o punto decimal; null si no es un número utilizable. */
export function parseDecimal(value: string): number | null {
  const text = value.trim().replace(',', '.');
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

const formatNumber = (value: number, decimals: number) => round(value, decimals).toLocaleString('es-MX', { maximumFractionDigits: decimals });

// ---------- Peso corporal y cargas ----------
export const weightFromKg = (kg: number, unit: WeightUnit): number => round(unit === 'lb' ? kg / KG_PER_LB : kg, 1);
/** Dos decimales bastan para que 135 lb vuelvan a leerse como 135 lb. */
export const weightToKg = (value: number, unit: WeightUnit): number => round(unit === 'lb' ? value * KG_PER_LB : value, 2);
export const formatWeight = (kg: number, unit: WeightUnit): string => `${formatNumber(weightFromKg(kg, unit), 1)} ${unit}`;

/** Una carga se muestra en pasos que existen en discos y mancuernas. */
export const loadFromKg = (kg: number, unit: WeightUnit): number => {
  const value = unit === 'lb' ? kg / KG_PER_LB : kg;
  const snapped = nearest(value, 0.5);
  return Math.abs(snapped - value) < 0.03 ? snapped : round(value, 1);
};
export const formatLoad = (kg: number, unit: WeightUnit): string => {
  const value = loadFromKg(kg, unit);
  return `${formatNumber(value, value >= 1000 ? 0 : 1)} ${unit}`;
};
/** Las sugerencias sí se redondean al salto real: 2.5 lb o 0.5 kg. */
export const suggestedLoad = (kg: number, unit: WeightUnit): number => nearest(unit === 'lb' ? kg / KG_PER_LB : kg, unit === 'lb' ? 2.5 : 0.5);
export const loadStep = (unit: WeightUnit): number => (unit === 'lb' ? 5 : 2.5);

// ---------- Alimentos ----------
export type QuantityUnit = 'g' | 'kg' | 'oz' | 'lb' | 'ml' | 'l' | 'floz' | 'cup';
const GRAMS_PER_UNIT: Record<QuantityUnit, number> = {
  g: 1, kg: 1000, oz: G_PER_OZ, lb: KG_PER_LB * 1000,
  // Bebidas: densidad cercana al agua, igual que el resto de la app.
  ml: 1, l: 1000, floz: ML_PER_FLOZ, cup: 240,
};
export const QUANTITY_LABELS: Record<QuantityUnit, string> = { g: 'g', kg: 'kg', oz: 'oz', lb: 'lb', ml: 'ml', l: 'litros', floz: 'fl oz', cup: 'tazas' };
export const quantityToGrams = (value: number, unit: QuantityUnit): number => round(value * GRAMS_PER_UNIT[unit], 1);
export const quantityFromGrams = (grams: number, unit: QuantityUnit): number => round(grams / GRAMS_PER_UNIT[unit], unit === 'g' || unit === 'ml' ? 0 : 2);
export const defaultQuantityUnit = (units: MeasurementUnits): QuantityUnit => units.food;

export function formatFood(grams: number, unit: FoodUnit): string {
  if (unit === 'g') return grams >= 1000 ? `${formatNumber(grams / 1000, 2)} kg` : `${formatNumber(grams, 0)} g`;
  const ounces = grams / G_PER_OZ;
  return ounces >= 16 ? `${formatNumber(ounces / 16, 2)} lb` : `${formatNumber(ounces, 1)} oz`;
}
export function formatVolume(ml: number, unit: VolumeUnit): string {
  if (unit === 'floz') return `${formatNumber(ml / ML_PER_FLOZ, 1)} fl oz`;
  return ml >= 1000 ? `${formatNumber(ml / 1000, 2)} l` : `${formatNumber(ml, 0)} ml`;
}

// ---------- Estatura ----------
export function feetAndInches(cm: number): { feet: number; inches: number } {
  const total = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(total / 12), inches: total % 12 };
}
export const feetToCm = (feet: number, inches: number): number => round((feet * 12 + inches) * CM_PER_INCH, 1);

/** Traduce las cantidades escritas dentro de recetas e indicaciones. */
export function convertText(text: string, units: MeasurementUnits): string {
  // Se traduce antes de convertir: el diccionario conoce «{0} g de avena», no las onzas.
  return translate(text).replace(/(\d+(?:[.,]\d+)?)\s?(kg|g|ml|l)\b(?!\/)/gi, (match, amount: string, rawUnit: string) => {
    const value = parseDecimal(amount);
    if (value === null) return match;
    const unit = rawUnit.toLowerCase();
    if (unit === 'kg') return units.weight === 'lb' ? `${formatNumber(suggestedLoad(value, 'lb'), 1)} lb` : match;
    if (unit === 'g') return units.food === 'oz' ? formatFood(value, 'oz') : match;
    return units.volume === 'floz' ? formatVolume(unit === 'l' ? value * 1000 : value, 'floz') : match;
  });
}
