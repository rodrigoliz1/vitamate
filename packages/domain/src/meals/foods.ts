/**
 * Ingredientes de las recetas: nutrición por 100 g tal como se miden al cocinar
 * (tablas de composición de alimentos, redondeadas), alérgenos y precio de referencia.
 *
 * El precio es una referencia de VITAMATE para México (finales de 2026), por kilo, litro o
 * pieza. Sirve para comparar menús y para cuando PROFECO no tiene el producto; nunca se
 * presenta como precio oficial.
 */
export type Allergen = 'dairy' | 'gluten' | 'egg' | 'peanut' | 'nuts' | 'fish' | 'shellfish' | 'soy' | 'sesame';
export type FoodSource = 'plant' | 'meat' | 'fish' | 'egg' | 'dairy' | 'honey';
export type FoodUnitKind = 'g' | 'ml' | 'pieza';

export interface Food {
  /** Nombre dentro de la receta, en singular. */
  name: string;
  /** Plural, solo para lo que se cuenta por pieza. */
  plural?: string;
  /** Nombre en la lista del súper, si se compra distinto a como se mide. */
  buyName?: string;
  category: 'Proteínas' | 'Lácteos' | 'Cereales y leguminosas' | 'Frutas y verduras' | 'Semillas y grasas' | 'Bebidas vegetales' | 'Otros';
  source: FoodSource;
  allergens: Allergen[];
  unit: FoodUnitKind;
  gramsPerPiece: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** MXN por kilo, litro o pieza. */
  price: number;
  /** Cuánto se compra por cada unidad usada: cáscara, hueso o grano que crece al cocerse. */
  buyFactor: number;
  /** Tamaño mínimo que se compra, en g, ml o piezas. */
  pack: number;
  /** Dura varias semanas: al costo de la semana solo cuenta lo que se usa. */
  pantry: boolean;
  /** Redondeo de cocina y tope por porción. */
  step: number;
  max: number;
  /** Medida casera: cuántos g o ml caben en una. */
  measure?: { size: number; one: string; many: string };
}

const english: Record<string, string> = {
  taza: 'cup', tazas: 'cups', cucharada: 'tablespoon', cucharadas: 'tablespoons',
};
type Pair = readonly [es: string, en: string];
type Options = Partial<Pick<Food, 'source' | 'allergens' | 'unit' | 'gramsPerPiece' | 'buyFactor' | 'pack' | 'pantry' | 'step' | 'max'>> & { plural?: Pair; buy?: Pair; cup?: number; spoon?: number };

function food([name, nameEn]: Pair, category: Food['category'], [kcal, protein, carbs, fat]: readonly [number, number, number, number], price: number, options: Options = {}): Food {
  english[name] = nameEn;
  if (options.plural) english[options.plural[0]] = options.plural[1];
  if (options.buy) english[options.buy[0]] = options.buy[1];
  const unit = options.unit ?? 'g';
  return {
    name, plural: options.plural?.[0], buyName: options.buy?.[0], category, kcal, protein, carbs, fat, price, unit,
    source: options.source ?? 'plant', allergens: options.allergens ?? [], gramsPerPiece: options.gramsPerPiece ?? 1,
    buyFactor: options.buyFactor ?? 1, pack: options.pack ?? (unit === 'pieza' ? 1 : 100), pantry: options.pantry ?? false,
    step: options.step ?? (unit === 'pieza' ? 1 : 5), max: options.max ?? (unit === 'pieza' ? 6 : 450),
    measure: options.cup ? { size: options.cup, one: 'taza', many: 'tazas' } : options.spoon ? { size: options.spoon, one: 'cucharada', many: 'cucharadas' } : undefined,
  };
}

const P = 'Proteínas', L = 'Lácteos', C = 'Cereales y leguminosas', V = 'Frutas y verduras', G = 'Semillas y grasas', B = 'Bebidas vegetales', O = 'Otros';
const meat: Options = { source: 'meat', max: 320 };
const fish: Options = { source: 'fish', allergens: ['fish'], max: 320 };
const dairy: Options = { source: 'dairy', allergens: ['dairy'] };

export const FOODS = {
  chicken: food(['pechuga de pollo', 'chicken breast'], P, [120, 22.5, 0, 2.6], 155, meat),
  thigh: food(['muslo de pollo sin piel ni hueso', 'boneless skinless chicken thigh'], P, [135, 19.5, 0, 6.3], 115, meat),
  turkey: food(['pavo molido magro', 'lean ground turkey'], P, [135, 21, 0, 5.5], 170, meat),
  beef: food(['carne de res molida magra', 'lean ground beef'], P, [158, 21, 0, 8], 195, meat),
  steak: food(['bistec de res', 'thin beef steak'], P, [145, 22, 0, 6], 215, meat),
  pork: food(['lomo de cerdo', 'pork loin'], P, [143, 21.5, 0, 6], 140, meat),
  salmon: food(['salmón', 'salmon'], P, [195, 20.5, 0, 12.5], 390, fish),
  tilapia: food(['filete de tilapia', 'tilapia fillet'], P, [96, 20, 0, 1.7], 135, fish),
  tuna: food(['atún en agua drenado', 'drained canned tuna in water'], P, [112, 25, 0, 1], 200, { ...fish, buy: ['Atún en agua', 'Canned tuna in water'], pack: 100 }),
  shrimp: food(['camarón limpio', 'peeled shrimp'], P, [90, 20, 0.5, 1], 260, { source: 'fish', allergens: ['shellfish'], max: 320 }),
  egg: food(['huevo', 'egg'], P, [143, 12.6, 0.7, 9.5], 3.2, { source: 'egg', allergens: ['egg'], unit: 'pieza', gramsPerPiece: 50, plural: ['huevos', 'eggs'], pack: 6, max: 4 }),
  whites: food(['claras de huevo', 'egg whites'], P, [52, 11, 0.7, 0.2], 85, { source: 'egg', allergens: ['egg'], pack: 250, max: 300 }),
  tofu: food(['tofu firme', 'firm tofu'], P, [130, 14, 3, 7.5], 130, { allergens: ['soy'], pack: 400, max: 380 }),
  soyMince: food(['soya texturizada seca', 'dry textured soy protein'], P, [335, 50, 32, 1.5], 85, { allergens: ['soy'], pantry: true, max: 90 }),
  edamame: food(['edamame sin vaina', 'shelled edamame'], P, [121, 12, 9, 5], 130, { allergens: ['soy'], pack: 250, max: 260 }),

  yogurt: food(['yogurt griego natural sin azúcar', 'plain unsweetened Greek yogurt'], L, [66, 9.5, 4, 1.4], 95, { ...dairy, pack: 450, cup: 245, max: 400 }),
  milk: food(['leche descremada', 'skim milk'], L, [36, 3.5, 5, 0.3], 28, { ...dairy, unit: 'ml', pack: 1000, cup: 240, step: 10, max: 450 }),
  panela: food(['queso panela', 'panela cheese'], L, [206, 18, 4, 13], 150, { ...dairy, pack: 200, max: 160 }),
  fresco: food(['queso fresco', 'fresh cheese'], L, [264, 17, 4, 20], 150, { ...dairy, pack: 200, max: 60 }),
  oaxaca: food(['queso Oaxaca', 'Oaxaca cheese'], L, [300, 22, 3, 22], 180, { ...dairy, pack: 200, max: 100 }),
  cottage: food(['queso cottage bajo en grasa', 'low-fat cottage cheese'], L, [82, 11.5, 4.3, 2.3], 125, { ...dairy, pack: 400, cup: 225, max: 380 }),
  parmesan: food(['queso parmesano', 'parmesan cheese'], L, [420, 35, 8, 28], 420, { ...dairy, pantry: true, max: 25 }),

  oats: food(['avena en hojuelas', 'rolled oats'], C, [380, 13, 67, 6.8], 48, { buy: ['Avena', 'Oats'], allergens: ['gluten'], pantry: true, cup: 90, max: 130 }),
  rice: food(['arroz (pesado crudo)', 'rice (weighed raw)'], C, [360, 7, 79, 0.7], 32, { buy: ['Arroz', 'Rice'], pack: 500, cup: 190, max: 130 }),
  quinoa: food(['quinoa (pesada cruda)', 'quinoa (weighed raw)'], C, [368, 14, 64, 6], 130, { buy: ['Quinoa', 'Quinoa'], pack: 250, cup: 170, max: 150 }),
  pasta: food(['pasta integral seca', 'dry whole wheat pasta'], C, [350, 13.5, 70, 2.5], 65, { buy: ['Pasta integral', 'Whole wheat pasta'], allergens: ['gluten'], pack: 200, max: 140 }),
  tortilla: food(['tortilla de maíz', 'corn tortilla'], C, [218, 5.7, 44.6, 2.9], 0.75, { unit: 'pieza', gramsPerPiece: 26, plural: ['tortillas de maíz', 'corn tortillas'], pack: 10, max: 5 }),
  flourTortilla: food(['tortilla de harina integral', 'whole wheat tortilla'], C, [300, 9, 48, 7.5], 3.6, { unit: 'pieza', gramsPerPiece: 40, plural: ['tortillas de harina integral', 'whole wheat tortillas'], allergens: ['gluten'], pack: 8, max: 3 }),
  tostada: food(['tostada horneada', 'baked tostada'], C, [385, 8, 79, 4.5], 1.7, { unit: 'pieza', gramsPerPiece: 13, plural: ['tostadas horneadas', 'baked tostadas'], pack: 12, max: 5 }),
  bread: food(['rebanada de pan integral', 'slice whole wheat bread'], C, [247, 12, 42, 3.5], 2.7, { buy: ['Pan integral', 'Whole wheat bread'], unit: 'pieza', gramsPerPiece: 32, plural: ['rebanadas de pan integral', 'slices whole wheat bread'], allergens: ['gluten', 'sesame'], pack: 10, max: 4 }),
  roll: food(['bolillo', 'bolillo roll'], C, [275, 9, 56, 1.8], 3.5, { unit: 'pieza', gramsPerPiece: 65, plural: ['bolillos', 'bolillo rolls'], allergens: ['gluten'], step: 0.5, max: 2 }),
  beans: food(['frijoles de la olla cocidos', 'cooked beans'], C, [125, 8.3, 22.5, 0.6], 42, { buy: ['Frijol', 'Dry beans'], buyFactor: 0.42, pack: 250, cup: 175, max: 280 }),
  chickpeas: food(['garbanzos cocidos', 'cooked chickpeas'], C, [150, 8.5, 25, 2.4], 62, { buy: ['Garbanzo', 'Dry chickpeas'], buyFactor: 0.45, pack: 250, cup: 165, max: 320 }),
  lentils: food(['lentejas (pesadas crudas)', 'lentils (weighed raw)'], C, [350, 25, 60, 1.1], 46, { buy: ['Lentejas', 'Lentils'], pack: 250, cup: 190, max: 150 }),
  corn: food(['granos de elote', 'corn kernels'], C, [90, 3.3, 19, 1.4], 55, { pack: 200, cup: 150, max: 250 }),
  amaranth: food(['amaranto inflado', 'puffed amaranth'], C, [385, 14.5, 67, 7], 125, { pantry: true, max: 50 }),
  popcorn: food(['maíz palomero', 'popcorn kernels'], C, [375, 11, 74, 4.3], 38, { pantry: true, max: 60 }),
  hummus: food(['hummus', 'hummus'], C, [200, 7.5, 16, 12], 165, { allergens: ['sesame'], pack: 200, max: 130 }),

  potato: food(['papa', 'potato'], V, [77, 2, 17.5, 0.1], 34, { buyFactor: 1.05, max: 420 }),
  sweetPotato: food(['camote', 'sweet potato'], V, [86, 1.6, 20, 0.1], 36, { buyFactor: 1.1, max: 450 }),
  tomato: food(['jitomate', 'tomato'], V, [18, 0.9, 3.9, 0.2], 32),
  tomatillo: food(['tomate verde', 'tomatillo'], V, [32, 1, 5.8, 1], 38),
  onion: food(['cebolla', 'onion'], V, [40, 1.1, 9.3, 0.1], 30),
  zucchini: food(['calabacita', 'zucchini'], V, [17, 1.2, 3.1, 0.3], 32),
  carrot: food(['zanahoria', 'carrot'], V, [41, 0.9, 9.6, 0.2], 20),
  broccoli: food(['brócoli', 'broccoli'], V, [34, 2.8, 6.6, 0.4], 46),
  spinach: food(['espinaca', 'spinach'], V, [23, 2.9, 3.6, 0.4], 85),
  nopal: food(['nopal limpio', 'cleaned cactus paddle'], V, [16, 1.3, 3.3, 0.1], 38),
  mushroom: food(['champiñón', 'mushrooms'], V, [22, 3.1, 3.3, 0.3], 105),
  pepper: food(['pimiento', 'bell pepper'], V, [28, 1, 6, 0.3], 65),
  poblano: food(['chile poblano', 'poblano pepper'], V, [30, 1.2, 6.5, 0.3], 62),
  cucumber: food(['pepino', 'cucumber'], V, [15, 0.7, 3.6, 0.1], 28),
  lettuce: food(['lechuga', 'lettuce'], V, [15, 1.4, 2.9, 0.2], 42),
  cabbage: food(['col', 'cabbage'], V, [25, 1.3, 5.8, 0.1], 22),
  greenBeans: food(['ejotes', 'green beans'], V, [31, 1.8, 7, 0.2], 46),
  chayote: food(['chayote', 'chayote squash'], V, [19, 0.8, 4.5, 0.1], 28),
  jicama: food(['jícama', 'jicama'], V, [38, 0.7, 8.8, 0.1], 28, { buyFactor: 1.1 }),
  avocado: food(['aguacate', 'avocado'], V, [160, 2, 8.5, 14.7], 80, { buyFactor: 1.3, max: 100 }),
  lime: food(['limón', 'lime'], V, [30, 0.7, 10.5, 0.2], 1.5, { unit: 'pieza', gramsPerPiece: 30, plural: ['limones', 'limes'], max: 2 }),
  banana: food(['plátano', 'banana'], V, [89, 1.1, 22.8, 0.3], 3.5, { unit: 'pieza', gramsPerPiece: 115, plural: ['plátanos', 'bananas'], step: 0.5, max: 2 }),
  apple: food(['manzana', 'apple'], V, [52, 0.3, 13.8, 0.2], 8, { unit: 'pieza', gramsPerPiece: 170, plural: ['manzanas', 'apples'], step: 0.5, max: 2 }),
  papaya: food(['papaya', 'papaya'], V, [43, 0.5, 10.8, 0.3], 30, { buyFactor: 1.35 }),
  mango: food(['mango', 'mango'], V, [60, 0.8, 15, 0.4], 48, { buyFactor: 1.4 }),
  pineapple: food(['piña', 'pineapple'], V, [50, 0.5, 13, 0.1], 24, { buyFactor: 1.6 }),
  strawberry: food(['fresas', 'strawberries'], V, [32, 0.7, 7.7, 0.3], 75),
  berries: food(['frutos rojos congelados', 'frozen berries'], V, [48, 0.9, 11, 0.4], 140, { buy: ['Frutos rojos', 'Berries'], pack: 250 }),

  oil: food(['aceite vegetal', 'vegetable oil'], G, [820, 0, 0, 91], 42, { unit: 'ml', pantry: true, step: 2.5, spoon: 15, max: 25 }),
  oliveOil: food(['aceite de oliva', 'olive oil'], G, [820, 0, 0, 91], 190, { unit: 'ml', pantry: true, step: 2.5, spoon: 15, max: 25 }),
  walnuts: food(['nuez', 'walnuts'], G, [654, 15, 14, 65], 290, { allergens: ['nuts'], pantry: true, max: 40 }),
  peanuts: food(['cacahuates naturales', 'unsalted peanuts'], G, [567, 26, 16, 49], 95, { allergens: ['peanut'], pantry: true, max: 50 }),
  peanutButter: food(['crema de cacahuate', 'peanut butter'], G, [598, 24, 20, 50], 165, { allergens: ['peanut'], pantry: true, spoon: 16, max: 48 }),
  pepitas: food(['pepitas de calabaza', 'pumpkin seeds'], G, [560, 30, 11, 49], 190, { pantry: true, max: 40 }),
  chia: food(['chía', 'chia seeds'], G, [486, 17, 42, 31], 130, { pantry: true, spoon: 12, max: 45 }),
  soyDrink: food(['bebida de soya sin azúcar', 'unsweetened soy drink'], B, [36, 3.3, 1.7, 1.8], 34, { unit: 'ml', allergens: ['soy'], pack: 1000, cup: 240, step: 10, max: 450 }),
  coconutMilk: food(['leche de coco ligera', 'light coconut milk'], B, [70, 0.6, 2.5, 6.5], 95, { unit: 'ml', pack: 200, step: 10, max: 160 }),
  soySauce: food(['salsa de soya baja en sodio', 'low-sodium soy sauce'], O, [55, 8, 6, 0], 75, { unit: 'ml', allergens: ['soy', 'gluten'], pantry: true, spoon: 15, max: 25 }),
  honey: food(['miel', 'honey'], O, [304, 0.3, 82, 0], 150, { source: 'honey', pantry: true, spoon: 21, max: 21 }),
} satisfies Record<string, Food>;

export type FoodId = keyof typeof FOODS;
export const FOOD_ENGLISH: Readonly<Record<string, string>> = english;
export const foodById = (id: string): Food | undefined => (Object.hasOwn(FOODS, id) ? (FOODS as Record<string, Food>)[id] : undefined);

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Cómo se busca en el súper: «Pechuga de pollo», «Arroz». */
export const shoppingName = (item: Food): string => item.buyName ?? capital(item.unit === 'pieza' ? item.name : item.name);
for (const item of Object.values(FOODS) as Food[]) if (!item.buyName) english[shoppingName(item)] = capital(english[item.name]);

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX');

/** Lo que alguien escribe como alergia, agrupado por familia; ante la duda se evita de más. */
const ALLERGY_WORDS: Array<[RegExp, Allergen[]]> = [
  [/lacte|lactos|leche|queso|yogur|dairy|milk|cheese|caseina|casein/, ['dairy']],
  [/gluten|trigo|celiac|harina|wheat|\bpan\b|cebada|avena|\boats?\b/, ['gluten']],
  [/huevo|clara|\beggs?\b|albumina/, ['egg']],
  [/cacahuat|cacahuet|\bmani\b|peanut/, ['peanut']],
  [/nuez|nuece|frutos? secos?|almendra|avellana|pistache|walnut|almond|cashew|\bnuts?\b/, ['nuts', 'peanut']],
  [/marisco|camaron|crustace|shellfish|shrimp|seafood|langosta|cangrejo/, ['shellfish', 'fish']],
  [/pescado|salmon|\batun\b|tilapia|\bfish\b|\btuna\b/, ['fish']],
  [/\bsoya\b|\bsoja\b|^soy$|\bsoy (bean|milk|sauce|protein)|edamame|tofu/, ['soy']],
  [/ajonjoli|sesamo|sesame|tahini|hummus/, ['sesame']],
];
const FILLER = new Set(['alergia', 'alergias', 'alergico', 'alergica', 'ninguna', 'ninguno', 'nada', 'intolerancia', 'intolerante', 'sin', 'con', 'los', 'las', 'del', 'mas', 'muy', 'todo', 'todos', 'none', 'natural', 'seca', 'seco', 'pesado', 'integral', 'allergy', 'allergic', 'limpio', 'cocidos']);

export function allergensFrom(notes: readonly string[]): Set<Allergen> {
  return new Set(notes.flatMap((note) => ALLERGY_WORDS.filter(([words]) => words.test(plain(note))).flatMap(([, groups]) => groups)));
}

/** ¿El texto de la persona («no me gusta el jitomate», «tuna») nombra este alimento o platillo? */
export function mentions(notes: readonly string[], ...names: string[]): boolean {
  const targets = names.flatMap((name) => [plain(name), plain(english[name] ?? '')]).filter(Boolean);
  return notes.some((note) => (plain(note).match(/[a-z]{3,}/g) ?? []).filter((word) => !FILLER.has(word)).some((word) => {
    const stem = word.replace(/(?<=[a-z]{3})(es|s)$/, '');
    return targets.some((target) => new RegExp(`\\b${stem}(es|s)?\\b`).test(target));
  }));
}
