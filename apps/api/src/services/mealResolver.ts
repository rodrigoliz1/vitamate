import { curatedFoods } from '../catalog/curatedFoods.js';
import { findCommonDish } from '../catalog/commonDishes.js';
import { FoodRepository } from '../repositories/foodRepository.js';
import type { NormalizedFood } from '../types.js';

export type NutritionConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface MealComponent {
  name: string;
  amount: number;
  unit: string;
  grams: number | null;
  source: 'vitamate' | 'usda' | 'open_food_facts' | 'user' | 'estimate';
  sourceId: string | null;
  confidence: NutritionConfidence;
}

export interface Macros { calories: number; proteinG: number; carbohydratesG: number; fatG: number }
export interface ResolvedIngredient { macros: Macros; component: MealComponent; estimatedPortion: boolean }

const foods = new FoodRepository();
const curatedById = new Map(curatedFoods.map((food) => [food.externalId, food]));

/** Peso de una porción habitual de cada alimento básico del catálogo. */
const PORTION_GRAMS: Record<string, number> = {
  apple: 180, banana: 118, egg: 50, 'corn-tortilla': 28, 'flour-tortilla': 45, beans: 120, avocado: 150, machaca: 100,
  beef: 120, 'salsa-macha': 15, 'chicken-breast': 120, rice: 150, oats: 240, 'greek-yogurt': 150, salmon: 150, tuna: 130,
  ham: 30, 'whole-milk': 240, coffee: 240, 'steak-taco': 100, 'pastor-taco': 100, cheese: 30, horchata: 355,
  'double-burger': 280, fries: 120, 'pepperoni-pizza': 110, 'red-chilaquiles': 300, cream: 15,
};

/**
 * Alimentos básicos. Los patrones están anclados a propósito: con búsquedas
 * parciales "fresas" acababa siendo "res" y "caldo de pollo", pechuga.
 */
const BASIC_FOODS: Array<[RegExp, string]> = [
  [/^tortillas? de harina(?: integral)?$/, 'flour-tortilla'],
  [/^tortillas?(?: de ma[ií][zs]| de mais)?$/, 'corn-tortilla'],
  [/^huevos?(?: enteros?| duros?| hervidos?| tibios?)?$/, 'egg'],
  [/^frijol(?:es|itos)?(?: negros| bayos| pintos| de la olla| de olla| enteros)?$/, 'beans'],
  [/^machaca(?: de res)?$/, 'machaca'],
  [/^salsa macha$/, 'salsa-macha'],
  [/^(?:carne(?: (?:de res|asada|molida))?|res|bistec(?:es)?(?: de res)?|arrachera|filete de res)$/, 'beef'],
  [/^(?:pechugas?(?: de pollo)?(?: a la plancha| asada)?|pollo(?: a la plancha| deshebrado| desmenuzado)?)$/, 'chicken-breast'],
  [/^arroz(?: blanco| integral| al vapor)?$/, 'rice'],
  [/^avena(?: en agua)?$/, 'oats'],
  [/^yogh?urt?(?: griego)?(?: natural)?$/, 'greek-yogurt'],
  [/^(?:platanos?|bananas?)(?: tabasco)?$/, 'banana'],
  [/^manzanas?(?: verdes?| rojas?)?$/, 'apple'],
  [/^(?:aguacates?(?: hass| picado| en cubos)?)$/, 'avocado'],
  [/^(?:filetes? de )?salmon(?: a la plancha)?$/, 'salmon'],
  [/^(?:lata de )?atun(?: en agua)?$/, 'tuna'],
  [/^(?:jamon(?: de (?:pierna|pavo))?)$/, 'ham'],
  [/^leche(?: entera| deslactosada)?$/, 'whole-milk'],
  [/^cafes?(?: americanos?| negros?| solo| sin azucar)?$/, 'coffee'],
  [/^(?:tacos? (?:de )?bistec)$/, 'steak-taco'],
  [/^(?:(?:tacos? )?(?:de |al )?pastor)$/, 'pastor-taco'],
  [/^queso(?: panela| oaxaca| manchego| chihuahua| semiduro| amarillo)?$/, 'cheese'],
  [/^(?:aguas? de )?horchatas?$/, 'horchata'],
  [/^hamburguesas? dobles?(?: con queso)?$/, 'double-burger'],
  [/^papas?(?: a la francesa| fritas?)?$/, 'fries'],
  [/^(?:pizzas? (?:de |con )?peperoni|peperoni)$/, 'pepperoni-pizza'],
  [/^crema(?: acida| de leche)?$/, 'cream'],
];

/** Frases con "con" o "y" que nombran un solo alimento y no deben partirse. */
const INDIVISIBLE = [
  'cafes? con leche', 'arroz con leche', 'arroz con pollo', 'cereal con leche', 'chocolates? con leche', 'sand?wich(?:es)? de jamon (?:y|con) queso',
  'hamburguesas? con queso', 'nachos con queso', 'mole con pollo', 'pollo con mole', 'ensaladas? con pollo', 'caldo de pollo con verduras?', 'espagueti con carne',
];
const INDIVISIBLE_PATTERN = new RegExp(`\\b(?:${INDIVISIBLE.join('|')})\\b`, 'g');

const NUMBER_WORDS: Record<string, number> = {
  un: 1, uno: 1, una: 1, unos: 2, unas: 2, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};
const MASS_UNITS = 'kg|kilos?|kilogramos?|g|gr|grs|gramos?|ml|mililitros?|l|lts?|litros?';
const MEASURE_UNITS = 'tazas?|cucharaditas?|cucharadas?|cdtas?|cdas?|rebanadas?|piezas?|pzas?|porcion(?:es)?|raciones?|racion|guarnicion(?:es)?|platos?|platillos?|platotes?|platitos?|tazon(?:es)?|bowls?|orden(?:es)?|vasos?|latas?|botellas?|copas?|caballitos?|bolsas?|punados?|bolas?|rollos?|scoops?|trozos?|pedazos?';

export function normalizeFoodText(value: string): string {
  return value.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/pep+eron+i/g, 'peperoni').replace(/\s+/g, ' ').trim();
}

export function splitMealDescription(description: string): string[] {
  const protectedText = normalizeFoodText(description)
    .replace(INDIVISIBLE_PATTERN, (phrase) => phrase.replace(/ (con|y) /g, ' §$1§ '));
  return protectedText
    .replace(/^(?:un|una)\s+(?:bowl|tazon|plato)\s+con\s+/, '')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\s+(?:y|e|con|mas|ademas de|acompanad[oa]s? (?:de|con))\s+/g, ',')
    .split(/[,;+]+/)
    .map((item) => item.replace(/§/g, '').replace(/^(?:y|e|con)\s+/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

interface ParsedPortion { quantity: number; unit: string | null; massGrams: number | null; size: number; query: string }

export function parsePortion(segment: string): ParsedPortion {
  let query = normalizeFoodText(segment).replace(/^(?:como|aproximadamente|aprox|casi|solo|solamente|el|la|los|las)\s+/, '');
  let quantity = 1;
  let unit: string | null = null;
  let massGrams: number | null = null;
  let size = 1;

  const pinch = query.match(/^(?:(?:un|una)\s+)?(?:poco|poquito|chorrito|toque)\s+de\s+(.+)$/);
  if (pinch) return { quantity: 1, unit: 'g', massGrams: 15, size: 1, query: stripArticle(pinch[1]) };

  const mass = query.match(new RegExp(`^(\\d+(?:\\.\\d+)?)\\s*(${MASS_UNITS})\\s+(?:de\\s+)?(.+)$`))
    ?? query.match(new RegExp(`^(medio|un)\\s+(${MASS_UNITS})\\s+(?:de\\s+)?(.+)$`));
  if (mass) {
    const amount = mass[1] === 'medio' ? 0.5 : mass[1] === 'un' ? 1 : Number(mass[1]);
    const big = /^(?:kg|kilo|l$|lt|litro)/.test(mass[2]);
    // Para bebidas y caldos, 1 ml ≈ 1 g es una aproximación suficiente.
    massGrams = amount * (big ? 1000 : 1);
    return { quantity: amount, unit: /^(?:l|lt|ml|mili)/.test(mass[2]) ? (big ? 'l' : 'ml') : big ? 'kg' : 'g', massGrams, size: 1, query: stripArticle(mass[3]) };
  }

  const half = query.match(/^(?:la mitad de\s+(?:un|una)?|medi[oa]s?|1\/2)\s*(.+)$/);
  if (half) { quantity = 0.5; query = half[1]; }
  else {
    const numeric = query.match(/^(\d+(?:\.\d+)?)\s*x?\s+(.+)$/) ?? query.match(/^(\d+(?:\.\d+)?)([a-z].+)$/);
    const word = query.match(/^([a-z]+)\s+(.+)$/);
    if (numeric) { quantity = Number(numeric[1]); query = numeric[2]; }
    else if (word && NUMBER_WORDS[word[1]]) { quantity = NUMBER_WORDS[word[1]]; query = word[2]; }
    if (/^y medi[oa]\s+/.test(query)) { quantity += 0.5; query = query.replace(/^y medi[oa]\s+/, ''); }
  }

  const leadingSize = query.match(/^(buen|gran|grandes?|pequen[oa]s?|chic[oa]s?|mini)\s+(.+)$/);
  if (leadingSize) { size = sizeFactor(leadingSize[1]); query = leadingSize[2]; }

  const measured = query.match(new RegExp(`^(${MEASURE_UNITS})(\\s+(?:grandes?|chic[oa]s?|pequen[oa]s?|median[oa]s?|hond[oa]s?|bien servid[oa]s?|llen[oa]s?))?\\s+(?:de\\s+)?(.+)$`));
  if (measured) {
    unit = normalizeUnit(measured[1]);
    if (/^plat(?:ote)/.test(measured[1])) size *= 1.3;
    if (/^platit/.test(measured[1])) size *= 0.7;
    if (measured[2]) size *= sizeFactor(measured[2].trim());
    query = measured[3];
  }
  const trailingSize = query.match(/^(.+?)\s+(grandes?|chic[oa]s?|pequen[oa]s?|median[oa]s?|jumbo)$/);
  if (trailingSize) { size *= sizeFactor(trailingSize[2]); query = trailingSize[1]; }

  return { quantity: Math.min(50, Math.max(0.1, quantity)), unit, massGrams, size, query: stripArticle(query) };
}

function stripArticle(value: string): string {
  const query = value.replace(/^(?:el|la|los|las|de|un|una)\s+/, '').trim();
  // "Papas cocidas" no son papas fritas: ahí la cocción sí cambia el alimento.
  return /^papa/.test(query) ? query : query.replace(/\s+(?:cocid[oa]s?|crud[oa]s?|picad[oa]s?|caser[oa]s?)$/, '');
}

function sizeFactor(value: string): number {
  if (/^(?:gran|buen|jumbo|bien|hond)/.test(value)) return 1.3;
  if (/^(?:chic|pequen|mini)/.test(value)) return 0.7;
  return 1;
}

function normalizeUnit(value: string): string {
  if (/^(?:cdta|cucharadita)/.test(value)) return 'cucharadita';
  if (/^(?:cda|cucharada)/.test(value)) return 'cucharada';
  if (/^(?:pza|pieza|trozo|pedazo)/.test(value)) return 'pieza';
  if (/^(?:porcion|racion)/.test(value)) return 'porcion';
  if (/^guarnicion/.test(value)) return 'guarnicion';
  if (/^plat/.test(value)) return 'plato';
  if (/^(?:tazon|bowl)/.test(value)) return 'tazon';
  if (/^orden/.test(value)) return 'orden';
  return value.replace(/s$/, '');
}

/** Resuelve un alimento sólo cuando la coincidencia es inequívoca. */
export async function resolveIngredient(segment: string): Promise<ResolvedIngredient | null> {
  const portion = parsePortion(segment);
  if (!portion.query) return null;

  const basicId = BASIC_FOODS.find(([pattern]) => pattern.test(portion.query))?.[1];
  const basic = basicId ? curatedById.get(basicId) : undefined;
  if (basic) return fromFood(basic, portion, PORTION_GRAMS[basicId!] ?? 100);

  const dish = findCommonDish(portion.query);
  if (dish) {
    const pieces = portion.unit === 'orden' && dish.piecesPerOrder ? dish.piecesPerOrder : 1;
    const cups = portion.unit === 'taza' && dish.grams > 240 ? 240 / dish.grams : portion.unit === 'cucharada' ? 15 / dish.grams : 1;
    const servings = portion.massGrams !== null ? portion.massGrams / dish.grams : portion.quantity * portion.size * pieces * cups;
    return {
      macros: roundMacros({ calories: dish.calories * servings, proteinG: dish.proteinG * servings, carbohydratesG: dish.carbohydratesG * servings, fatG: dish.fatG * servings }),
      component: {
        name: dish.name,
        amount: Math.max(0.01, round(portion.quantity, 2)),
        unit: portion.unit ?? dish.unit,
        grams: Math.max(1, round(dish.grams * servings, 1)),
        source: 'vitamate',
        sourceId: dish.id,
        confidence: 'MEDIUM',
      },
      estimatedPortion: true,
    };
  }

  // La base externa sólo se usa cuando el usuario dio un peso y el nombre es el
  // mismo alimento; así nunca se inventa una porción de 100 g.
  if (portion.massGrams === null) return null;
  const candidates = await foods.search(portion.query, 8).catch(() => [] as NormalizedFood[]);
  const exact = candidates.find((food) => hasCompleteMacros(food) && isSameFood(portion.query, food.name));
  return exact ? fromFood(exact, portion, portion.massGrams) : null;
}

function fromFood(food: NormalizedFood, portion: ParsedPortion, portionGrams: number): ResolvedIngredient {
  const explicit = portion.massGrams !== null;
  const unitGrams = portion.unit === 'cucharada' ? 15 : portion.unit === 'cucharadita' ? 5 : portionGrams;
  const grams = explicit ? portion.massGrams! : unitGrams * portion.quantity * portion.size;
  const factor = grams / 100;
  return {
    macros: roundMacros({
      calories: (food.caloriesPer100g ?? 0) * factor,
      proteinG: (food.proteinPer100g ?? 0) * factor,
      carbohydratesG: (food.carbohydratesPer100g ?? 0) * factor,
      fatG: (food.fatPer100g ?? 0) * factor,
    }),
    component: {
      name: food.name.slice(0, 160),
      amount: Math.max(0.01, round(portion.quantity, 2)),
      unit: portion.unit ?? 'pieza',
      grams: Math.max(0.1, round(grams, 1)),
      source: food.source,
      sourceId: food.externalId,
      confidence: food.source === 'vitamate' ? (explicit ? 'HIGH' : 'MEDIUM') : explicit ? 'MEDIUM' : 'LOW',
    },
    estimatedPortion: !explicit || portion.massGrams === 15,
  };
}

function isSameFood(query: string, name: string): boolean {
  const tokens = (value: string) => normalizeFoodText(value).replace(/[^a-z0-9ñ ]+/g, ' ').split(' ')
    .filter((token) => token.length > 2 && !['del', 'con', 'las', 'los', 'natural', 'fresco', 'fresca'].includes(token))
    .map((token) => token.replace(/(?:es|s)$/, ''));
  const wanted = tokens(query);
  const found = new Set(tokens(name));
  return wanted.length > 0 && wanted.length === found.size && wanted.every((token) => found.has(token));
}

function hasCompleteMacros(food: NormalizedFood): boolean {
  return [food.caloriesPer100g, food.proteinPer100g, food.carbohydratesPer100g, food.fatPer100g]
    .every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0);
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function roundMacros(value: Macros): Macros {
  return { calories: Math.max(0, Math.round(value.calories)), proteinG: Math.max(0, round(value.proteinG, 1)), carbohydratesG: Math.max(0, round(value.carbohydratesG, 1)), fatG: Math.max(0, round(value.fatG, 1)) };
}

export function sumMacros(items: Macros[]): Macros {
  return roundMacros(items.reduce((sum, item) => ({
    calories: sum.calories + item.calories, proteinG: sum.proteinG + item.proteinG,
    carbohydratesG: sum.carbohydratesG + item.carbohydratesG, fatG: sum.fatG + item.fatG,
  }), { calories: 0, proteinG: 0, carbohydratesG: 0, fatG: 0 }));
}
