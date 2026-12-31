import { localDateKey, type DailyMealPlanSlot, type DailyNutritionSummary, type MealPlanOption, type MealType, type NutritionTarget, type UserProfile, type WeeklyMealPlan, type WeeklyMealPlanDay } from '../index.js';
import { allergensFrom, mentions, type Allergen } from './foods.js';
import { candidatesFor, foodWords, fruitFor, MACRO_KEYS, readyTarget } from './planner.js';
import { fitPortion, optionFromPortion, type PriceBook } from './portions.js';
import { RECIPES } from './recipes.js';

/** Un platillo tal como se sirve: `count` × `unit` («3 rebanadas») es la porción normal y sus valores son de toda la porción. */
export interface DishVersion {
  name: string;
  calories: number; proteinG: number; carbohydratesG: number; fatG: number;
  count: number; unit: string;
  ingredients: string[];
  steps: string[];
  prepMinutes: number;
  difficulty: UserProfile['cookingLevel'];
  /** Una frase: qué cambia o qué conviene saber. */
  note: string;
}
/** Algo que a la persona le gusta comer. Va una vez por semana, en el día y el momento que ella elige. */
export interface FavoriteDish {
  id: string;
  createdAt: string;
  name: string;
  /** De dónde es. Sin lugar, se cocina en casa. */
  place: string;
  recipe: string;
  mealType: MealType;
  /** 0 es lunes. */
  weekday: number;
  /** Lo que se decidió: el de siempre, la alternativa, o guardado sin entrar al plan. */
  choice: 'original' | 'alternative' | 'none';
  original: DishVersion;
  alternative: DishVersion | null;
}
/** Propuesta que se revisa antes de guardar nada. */
export interface DishProposal { original: DishVersion; alternative: DishVersion | null; conflicts: string[] }
export const FAVORITE_LIMIT = 20;
const PREFIX = 'favorite-';
export const favoriteIdOf = (option: Pick<MealPlanOption, 'id'>): string | null => (option.id.startsWith(PREFIX) ? option.id.slice(PREFIX.length).replace(/-(?:original|alternative)$/, '') : null);

/** Un antojo cabe, pero no se lleva el día: más de esto y se sirve una porción menor. */
const DAY_SHARE = 0.55;
/** Ninguna comida baja de aquí para hacerle lugar a otra. */
const FLOOR = 0.45;
type Macros = Pick<DailyNutritionSummary, 'calories' | 'proteinG' | 'carbohydratesG' | 'fatG'>;

/** Porción más grande que cabe, en unidades que se pueden servir. */
export function dishServing(dish: DishVersion, dayCalories: number): number {
  const count = Math.max(0.5, dish.count || 1);
  const step = count >= 3 && Number.isInteger(count) ? 1 : count >= 1.5 ? 0.5 : 0.25;
  let serving = count;
  while (serving - step >= step - 1e-6 && (dish.calories * serving) / count > dayCalories * DAY_SHARE) serving -= step;
  return Math.round(serving * 100) / 100;
}

const QUARTER: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };
export const servingText = (amount: number): string => { const whole = Math.floor(amount); const rest = QUARTER[String(Math.round((amount - whole) * 100) / 100)] ?? ''; return `${whole || (rest ? '' : 0)}${rest}`; };
/** «150 g de coliflor» a media porción es «75 g de coliflor». */
const scaleLine = (line: string, scale: number) => scale === 1 ? line : line.replace(/^\d+(?:\.\d+)?/, (value) => { const next = Number(value) * scale; return String(next >= 20 ? Math.round(next / 5) * 5 : Math.max(0.5, Math.round(next * 2) / 2)); });

export function dishOption(dish: FavoriteDish, choice: 'original' | 'alternative', dayCalories: number, mealType: MealType = dish.mealType): MealPlanOption {
  const version = choice === 'alternative' && dish.alternative ? dish.alternative : dish.original;
  const serving = dishServing(version, dayCalories);
  const scale = serving / Math.max(0.5, version.count || 1);
  const bought = choice === 'original' && Boolean(dish.place);
  const portion = `${servingText(serving)} ${version.unit}`.trim();
  return {
    id: `${PREFIX}${dish.id}-${choice}`, name: version.name, mealType,
    calories: Math.round(version.calories * scale), proteinG: Math.round(version.proteinG * scale), carbohydratesG: Math.round(version.carbohydratesG * scale), fatG: Math.round(version.fatG * scale),
    ingredients: bought || !version.ingredients.length ? [portion] : version.ingredients.map((line) => scaleLine(line, scale)),
    steps: version.steps, prepMinutes: version.prepMinutes, difficulty: version.difficulty, imageUrl: null,
    portion, ...(bought ? { place: dish.place } : {}),
  };
}

/** Ingredientes comunes que llevan cada alérgeno. Un platillo escrito a mano no viene del catálogo. */
const HIDDEN: Record<Allergen, RegExp> = {
  dairy: /\b(leche|queso|quesos|crema|mantequilla|yogur\w*|requeson|mozzarella|parmesano|panela|nata|suero|helado|milk|cheese|cream|butter|yogurt|whey)\b/,
  gluten: /\b(pan|trigo|harina|pasta|espagueti|masa|pizza|tortillas? de harina|galletas?|cebada|centeno|cuscus|empanizad\w*|bread|wheat|flour|dough|noodles?)\b/,
  egg: /\b(huevos?|clara|claras|yema|yemas|mayonesa|eggs?|mayo|mayonnaise)\b/, peanut: /\b(cacahuates?|mani|peanuts?)\b/,
  nuts: /\b(nuez|nueces|almendras?|avellanas?|pistaches?|macadamia|pesto|nuts?|almonds?|walnuts?|pecans?|cashews?|hazelnuts?|pistachios?)\b/,
  fish: /\b(pescados?|atun|salmon|tilapia|anchoas?|sardinas?|bacalao|surimi|fish|tuna|anchov\w+|sardines?|cod)\b/,
  shellfish: /\b(camaron|camarones|langostinos?|langosta|cangrejo|jaiba|pulpo|calamar|calamares|ostiones?|mejillones|almejas?|shrimps?|prawns?|lobster|crab|octopus|squid|oysters?|mussels|clams?)\b/,
  soy: /\b(soya|soja|tofu|edamames?|tempeh|miso|soy)\b/, sesame: /\b(ajonjoli|sesamo|tahini|sesame)\b/,
};
/** «Pizza de coliflor» no lleva trigo ni «leche de almendra» lleva leche: queda sólo de qué están hechas. */
const flat = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b(?:pizza|pasta|pan|masa|harina|tortillas?|base|leche|queso|crema|yogur)(?: individual)? (?:de|con base de) (coliflor|calabaza|calabacita|garbanzos?|arroz|maiz|nopal|lentejas?|papa|camote|almendras?|coco|avena|soya|cacahuate)\b/g, '$1')
  .replace(/\b(?:sin|free of|without) \w+/g, '').replace(/\b(?:gluten|dairy|nut|egg|lactose)[- ]free \w+/g, '');
/** Alergias escritas en el perfil que aparecen en el platillo: ese no se ofrece. */
export function dishConflicts(profile: Pick<UserProfile, 'allergies'>, version: Pick<DishVersion, 'name' | 'ingredients'>): string[] {
  const text = flat([version.name, ...version.ingredients].join(' \n '));
  return (profile.allergies ?? []).filter((allergy) => mentions(foodWords([allergy]), version.name, ...version.ingredients) || [...allergensFrom([allergy])].some((kind) => HIDDEN[kind].test(text)));
}

const selected = (slot: DailyMealPlanSlot) => slot.options[slot.selectedOptionIndex ?? 0];
const sum = (options: Macros[]): Macros => Object.fromEntries(MACRO_KEYS.map((key) => [key, options.reduce((total, option) => total + option[key], 0)])) as unknown as Macros;
export const dayTotals = (day: WeeklyMealPlanDay): Macros => sum(day.plan.meals.map(selected));
const NEAREST: Record<MealType, MealType[]> = { breakfast: ['breakfast', 'lunch', 'dinner', 'snack'], lunch: ['lunch', 'dinner', 'breakfast', 'snack'], dinner: ['dinner', 'lunch', 'breakfast', 'snack'], snack: ['snack', 'dinner', 'lunch', 'breakfast'] };

/** Pone los platillos en su día y reparte lo que queda de la meta entre las demás comidas. Lo ya registrado no se mueve. */
export function placeDishes(day: WeeklyMealPlanDay, dishes: FavoriteDish[], profile: UserProfile, target: NutritionTarget | null, locked: ReadonlySet<string> = new Set(), prices: PriceBook = {}): WeeklyMealPlanDay {
  const goal = readyTarget(target);
  const slots = day.plan.meals;
  if (!goal || !slots.length || !dishes.length) return day;
  const placed = new Map<string, MealPlanOption>();
  for (const dish of dishes) {
    if (dish.choice === 'none') continue;
    const slot = NEAREST[dish.mealType].flatMap((type) => slots.filter(({ mealType }) => mealType === type)).find(({ id }) => !locked.has(id) && !placed.has(id));
    if (slot) placed.set(slot.id, dishOption(dish, dish.choice, goal.calories, slot.mealType));
  }
  if (!placed.size) return day;
  const left = { ...goal };
  for (const slot of slots) { const fixed = placed.get(slot.id) ?? (locked.has(slot.id) ? selected(slot) : null); if (fixed) for (const key of MACRO_KEYS) left[key] -= fixed[key]; }
  const open = slots.filter(({ id }) => !placed.has(id) && !locked.has(id)).sort((a, b) => a.target.calories - b.target.calories);
  const fruit = fruitFor(profile);
  const refitted = new Map<string, DailyMealPlanSlot>();
  const used = new Set(open.map((slot) => selected(slot).id));
  open.forEach((slot, position) => {
    const pending = open.slice(position).reduce((total, item) => total + item.target.calories, 0);
    const share = slot.target.calories / Math.max(1, pending);
    const aim = Object.fromEntries(MACRO_KEYS.map((key) => [key, Math.max(slot.target[key] * (key === 'proteinG' ? 0.8 : FLOOR), left[key] * share)])) as unknown as DailyNutritionSummary;
    const fit = (option: MealPlanOption) => { const recipe = RECIPES.find(({ id }) => id === option.id); return recipe ? { recipe, portion: fitPortion(recipe, aim, fruit) } : null; };
    const options = slot.options.map((option, index) => {
      let best = fit(option);
      // La misma receta, en otra cantidad, casi siempre alcanza; si no, entra una que sí cuadre.
      if (best && index === (slot.selectedOptionIndex ?? 0) && best.portion.error > 0.45) {
        const others = candidatesFor(slot.mealType, profile, 8).filter(({ id }) => !used.has(id) && !slot.options.some((item) => item.id === id)).map((recipe) => ({ recipe, portion: fitPortion(recipe, aim, fruit) })).sort((a, b) => a.portion.error - b.portion.error);
        if (others[0] && others[0].portion.error < best.portion.error - 0.2) { best = others[0]; used.add(best.recipe.id); }
      }
      return best ? optionFromPortion(best.recipe, slot.mealType, best.portion, prices, option.imageUrl) : option;
    }) as [MealPlanOption, MealPlanOption];
    refitted.set(slot.id, { ...slot, options });
    const chosen = options[slot.selectedOptionIndex ?? 0];
    for (const key of MACRO_KEYS) left[key] -= chosen[key];
  });
  return { ...day, plan: { ...day.plan, meals: slots.map((slot) => {
    const dish = placed.get(slot.id);
    // El platillo queda elegido y lo que había sigue a un toque.
    if (dish) return { ...slot, options: [dish, selected(slot)], selectedOptionIndex: 0 };
    return refitted.get(slot.id) ?? slot;
  }) } };
}

const marksOf = (day: WeeklyMealPlanDay) => day.plan.meals.flatMap(({ options }) => options.flatMap((option) => favoriteIdOf(option) ? [option.id] : [])).sort().join();
/** Deja la semana como pide la lista de favoritos: sólo cambian los días de hoy en adelante que lo necesitan. `fresh` es el menú sin favoritos. */
export function weekWithDishes(plan: WeeklyMealPlan, fresh: WeeklyMealPlan, dishes: FavoriteDish[], profile: UserProfile, target: NutritionTarget | null, now = new Date(), locked: ReadonlySet<string> = new Set(), prices: PriceBook = {}): WeeklyMealPlan {
  const today = localDateKey(now);
  return { ...plan, days: plan.days.map((day, index) => {
    if (day.dateKey < today) return day;
    const wanted = dishes.filter(({ choice, weekday }) => choice !== 'none' && weekday === index);
    const marks = marksOf(day);
    if (marks === wanted.map((dish) => `${PREFIX}${dish.id}-${dish.choice}`).sort().join()) return day;
    const base = marks ? fresh.days[index] : day;
    const kept = { ...base, plan: { ...base.plan, meals: base.plan.meals.map((slot) => locked.has(slot.id) ? day.plan.meals.find(({ id }) => id === slot.id) ?? slot : slot) } };
    return placeDishes(kept, wanted, profile, target, locked, prices);
  }) };
}
