import type { MealType, UserProfile } from '../index.js';
import { FOODS, type FoodId } from './foods.js';

/** P: se ajusta con la proteína. C: con los carbohidratos. F: con las grasas. X: cantidad fija. */
export type PortionRole = 'P' | 'C' | 'F' | 'X';
export interface RecipeIngredient { food: FoodId; amount: number; role: PortionRole }
export interface Recipe {
  id: string;
  name: string;
  mealTypes: MealType[];
  cuisine: string;
  prepMinutes: number;
  difficulty: UserProfile['cookingLevel'];
  /** Días que se conserva en refrigeración ya preparada. */
  keepsDays: number;
  ingredients: RecipeIngredient[];
  seasonings: string | null;
  steps: string[];
}

const english: Record<string, string> = {};
export const RECIPE_ENGLISH: Readonly<Record<string, string>> = english;
english['Acompaña con la fruta.'] = 'Serve with the fruit.';
type Pair = readonly [es: string, en: string];
const TYPES: Record<string, MealType> = { B: 'breakfast', L: 'lunch', D: 'dinner', S: 'snack' };
const LEVELS = { 1: 'basic', 2: 'intermediate' } as const;
const say = ([es, en]: Pair) => { english[es] = en; return es; };

/** `portions`: «chicken:170P rice:65C broccoli:100», en g, ml o piezas para una porción base. */
function recipe(id: string, name: Pair, meta: { for: string; cuisine: string; min: number; level?: 1 | 2; keeps: number }, portions: string, seasonings: Pair | null, steps: Pair[]): Recipe {
  return {
    id, name: say(name), mealTypes: [...meta.for].map((letter) => TYPES[letter]), cuisine: meta.cuisine, prepMinutes: meta.min,
    difficulty: LEVELS[meta.level ?? 1], keepsDays: meta.keeps, seasonings: seasonings && say(seasonings), steps: steps.map(say),
    ingredients: portions.split(' ').map((part) => {
      const [, food, amount, role] = /^(\w+):([\d.]+)([PCF]?)$/.exec(part) ?? [];
      if (!food || !Object.hasOwn(FOODS, food)) throw new Error(`${id}: ${part}`);
      return { food: food as FoodId, amount: Number(amount), role: (role || 'X') as PortionRole };
    }),
  };
}

const CHICKEN_DONE: Pair = ['El pollo está listo cuando el centro ya no se ve rosado (74 °C).', 'The chicken is done when the center is no longer pink (165 °F).'];
const WARM_TORTILLAS: Pair = ['Calienta las tortillas en un comal, sin aceite.', 'Warm the tortillas on a dry griddle.'];
const COOK_RICE: Pair = ['Enjuaga el arroz y cuécelo tapado con el doble de agua a fuego bajo, unos 15 minutos.', 'Rinse the rice and simmer it covered in twice as much water over low heat, about 15 minutes.'];
const LIME_CUMIN: Pair = ['Comino, orégano y sal', 'Cumin, oregano and salt'];
const GARLIC: Pair = ['Ajo, sal y pimienta', 'Garlic, salt and pepper'];
const CINNAMON: Pair = ['Canela', 'Cinnamon'];

export const RECIPES: Recipe[] = [
  // ---------- Desayunos ----------
  recipe('oats-berries-yogurt', ['Avena cremosa con frutos rojos', 'Creamy oatmeal with berries'], { for: 'B', cuisine: 'casera', min: 10, keeps: 3 },
    'oats:50C yogurt:200P berries:100 walnuts:10F', CINNAMON, [
      ['Cocina la avena con el doble de agua a fuego medio, moviendo, de 5 a 6 minutos.', 'Cook the oats in twice as much water over medium heat, stirring, for 5 to 6 minutes.'],
      ['Entibia los frutos rojos en el microondas 1 minuto para que suelten su jugo.', 'Warm the berries in the microwave for 1 minute so they release their juice.'],
      ['Sirve la avena con el yogurt encima, los frutos rojos, la nuez y canela.', 'Top the oats with the yogurt, berries, walnuts and cinnamon.'],
    ]),
  recipe('tofu-oats-berries', ['Avena proteica vegetal con frutos rojos', 'Plant-based protein oatmeal with berries'], { for: 'B', cuisine: 'casera', min: 12, keeps: 3 },
    'oats:45C soyDrink:250P tofu:120P berries:100 peanutButter:12F', CINNAMON, [
      ['Licúa el tofu con la bebida de soya hasta que quede una crema lisa.', 'Blend the tofu with the soy drink until smooth and creamy.'],
      ['Cocina la avena en esa crema a fuego medio-bajo, moviendo, unos 7 minutos.', 'Cook the oats in that cream over medium-low heat, stirring, about 7 minutes.'],
      ['Sirve con los frutos rojos, la crema de cacahuate y canela.', 'Serve with the berries, peanut butter and cinnamon.'],
    ]),
  recipe('eggs-beans-tortilla', ['Huevos con frijoles y tortilla', 'Eggs with beans and tortilla'], { for: 'BD', cuisine: 'mexicana', min: 15, keeps: 1 },
    'egg:2P whites:90P beans:110C tortilla:2C tomato:80 onion:20 avocado:25F', ['Cilantro, chile y sal', 'Cilantro, chili and salt'], [
      ['Pica el jitomate y la cebolla con cilantro y chile para hacer un pico de gallo.', 'Dice the tomato and onion with cilantro and chili to make pico de gallo.'],
      ['Bate los huevos con las claras y cocínalos en un sartén antiadherente a fuego medio hasta que cuajen.', 'Beat the eggs with the whites and cook them in a nonstick pan over medium heat until set.'],
      ['Calienta los frijoles y las tortillas.', 'Heat the beans and tortillas.'],
      ['Sirve todo con el pico de gallo y el aguacate.', 'Serve everything with the pico de gallo and avocado.'],
    ]),
  recipe('nopales-egg-scramble', ['Huevos revueltos con nopales', 'Scrambled eggs with cactus'], { for: 'BD', cuisine: 'mexicana', min: 15, keeps: 2 },
    'egg:2P whites:100P nopal:130 tomato:80 onion:30 beans:100C tortilla:2C oil:2.5F', ['Orégano, chile y sal', 'Oregano, chili and salt'], [
      ['Cocina el nopal en cubos con sal en un sartén seco hasta que suelte la baba y se evapore, unos 6 minutos.', 'Cook the diced cactus with salt in a dry pan until its liquid comes out and evaporates, about 6 minutes.'],
      ['Agrega el aceite, la cebolla y el jitomate picados; sofríe 3 minutos.', 'Add the oil, diced onion and tomato; sauté for 3 minutes.'],
      ['Vierte los huevos batidos con las claras y mueve hasta que cuajen.', 'Pour in the beaten eggs and whites and stir until set.'],
      ['Acompaña con los frijoles y las tortillas calientes.', 'Serve with the beans and warm tortillas.'],
    ]),
  recipe('green-chilaquiles', ['Chilaquiles verdes horneados con pollo', 'Baked green chilaquiles with chicken'], { for: 'BL', cuisine: 'mexicana', min: 30, level: 2, keeps: 1 },
    'tortilla:4C chicken:110P tomatillo:180 onion:40 fresco:20F yogurt:40', ['Chile serrano, ajo, cilantro y sal', 'Serrano chili, garlic, cilantro and salt'], [
      ['Corta las tortillas en triángulos y hornéalas a 200 °C hasta que doren, unos 12 minutos.', 'Cut the tortillas into triangles and bake at 400 °F until golden, about 12 minutes.'],
      ['Mientras, hierve el pollo en agua con sal 15 minutos y deshébralo.', 'Meanwhile, simmer the chicken in salted water for 15 minutes and shred it.'],
      ['Hierve los tomates con el chile 6 minutos y licúalos con ajo, cilantro y la mitad de la cebolla.', 'Boil the tomatillos with the chili for 6 minutes and blend with garlic, cilantro and half the onion.'],
      ['Calienta la salsa, baña los totopos y termina con pollo, yogurt, queso y cebolla.', 'Heat the salsa, coat the chips and top with chicken, yogurt, cheese and onion.'],
    ]),
  recipe('molletes', ['Molletes de frijol con queso panela', 'Bean and panela cheese molletes'], { for: 'BD', cuisine: 'mexicana', min: 12, keeps: 1 },
    'roll:1C beans:110C panela:70P tomato:90 onion:20', ['Cilantro, chile y sal', 'Cilantro, chili and salt'], [
      ['Parte el bolillo a lo largo y retira el migajón.', 'Split the roll lengthwise and remove the soft crumb.'],
      ['Machaca los frijoles, úntalos y cubre con el queso en rebanadas.', 'Mash the beans, spread them and cover with the sliced cheese.'],
      ['Tuesta en horno o sartén tapado hasta que el queso se suavice, unos 6 minutos.', 'Toast in the oven or a covered pan until the cheese softens, about 6 minutes.'],
      ['Corona con pico de gallo de jitomate, cebolla, cilantro y chile.', 'Top with pico de gallo made with tomato, onion, cilantro and chili.'],
    ]),
  recipe('oat-banana-pancakes', ['Hotcakes de avena y plátano', 'Oat and banana pancakes'], { for: 'B', cuisine: 'casera', min: 18, keeps: 3 },
    'oats:45C banana:1 egg:2P whites:60P yogurt:100P honey:5F', ['Canela, vainilla y polvo para hornear', 'Cinnamon, vanilla and baking powder'], [
      ['Licúa la avena, el plátano, los huevos, las claras, canela y media cucharadita de polvo para hornear.', 'Blend the oats, banana, eggs, whites, cinnamon and half a teaspoon of baking powder.'],
      ['Deja reposar la mezcla 3 minutos para que espese.', 'Let the batter rest for 3 minutes to thicken.'],
      ['Cocina porciones pequeñas en un sartén antiadherente a fuego medio-bajo, 2 minutos por lado.', 'Cook small portions in a nonstick pan over medium-low heat, 2 minutes per side.'],
      ['Sirve con el yogurt y la miel.', 'Serve with the yogurt and honey.'],
    ]),
  recipe('spinach-mushroom-omelette', ['Omelette de espinaca y champiñón', 'Spinach and mushroom omelette'], { for: 'BD', cuisine: 'casera', min: 14, keeps: 1 },
    'egg:2P whites:100P spinach:50 mushroom:70 panela:35F bread:2C', GARLIC, [
      ['Saltea los champiñones con ajo hasta que doren, unos 4 minutos; agrega la espinaca y apaga cuando se reduzca.', 'Sauté the mushrooms with garlic until golden, about 4 minutes; add the spinach and turn off when wilted.'],
      ['Bate huevos y claras, viértelos en un sartén antiadherente y cocina a fuego medio-bajo.', 'Beat the eggs and whites, pour into a nonstick pan and cook over medium-low heat.'],
      ['Cuando casi cuaje, rellena con las verduras y el queso, dobla y deja 1 minuto más.', 'When almost set, fill with the vegetables and cheese, fold and leave 1 more minute.'],
      ['Acompaña con el pan tostado.', 'Serve with the toasted bread.'],
    ]),
  recipe('banana-oat-smoothie', ['Licuado de plátano, avena y cacahuate', 'Banana, oat and peanut butter smoothie'], { for: 'BS', cuisine: 'casera', min: 5, keeps: 1 },
    'milk:250P yogurt:120P banana:1 oats:30C peanutButter:12F', CINNAMON, [
      ['Licúa primero la avena sola hasta hacerla polvo.', 'First blend the oats on their own into a powder.'],
      ['Agrega la leche, el yogurt, el plátano, la crema de cacahuate y canela; licúa 1 minuto.', 'Add the milk, yogurt, banana, peanut butter and cinnamon; blend for 1 minute.'],
      ['Sirve con hielo y tómalo recién hecho.', 'Serve over ice and drink it fresh.'],
    ]),
  recipe('chia-mango-pudding', ['Pudín de chía con mango', 'Chia pudding with mango'], { for: 'BS', cuisine: 'casera', min: 8, keeps: 3 },
    'chia:25F soyDrink:250P mango:130C amaranth:15C', ['Vainilla o canela', 'Vanilla or cinnamon'], [
      ['Mezcla la chía con la bebida de soya y vainilla; mueve otra vez a los 5 minutos para que no se hagan grumos.', 'Mix the chia with the soy drink and vanilla; stir again after 5 minutes so it doesn’t clump.'],
      ['Refrigera al menos 2 horas o toda la noche.', 'Refrigerate for at least 2 hours or overnight.'],
      ['Sirve con el mango en cubos y el amaranto.', 'Serve with the diced mango and amaranth.'],
    ]),
  recipe('mexican-tofu-scramble', ['Tofu a la mexicana con frijoles', 'Mexican-style tofu scramble with beans'], { for: 'BD', cuisine: 'mexicana', min: 15, keeps: 3 },
    'tofu:190P tomato:100 onion:40 tortilla:2C beans:100C avocado:20F', ['Cúrcuma, chile, cilantro y sal', 'Turmeric, chili, cilantro and salt'], [
      ['Seca el tofu con un paño y desmorónalo con las manos.', 'Pat the tofu dry with a cloth and crumble it by hand.'],
      ['Sofríe la cebolla, el chile y el jitomate 3 minutos en un sartén antiadherente.', 'Sauté the onion, chili and tomato for 3 minutes in a nonstick pan.'],
      ['Agrega el tofu con cúrcuma y sal; cocina 6 minutos hasta que dore un poco.', 'Add the tofu with turmeric and salt; cook for 6 minutes until lightly golden.'],
      ['Sirve con frijoles, tortillas calientes y aguacate.', 'Serve with beans, warm tortillas and avocado.'],
    ]),
  recipe('papaya-cottage', ['Papaya con queso cottage y amaranto', 'Papaya with cottage cheese and amaranth'], { for: 'BS', cuisine: 'casera', min: 5, keeps: 1 },
    'cottage:200P papaya:230C amaranth:20C pepitas:10F', ['Limón y canela', 'Lime and cinnamon'], [
      ['Corta la papaya en cubos y báñala con limón.', 'Dice the papaya and dress it with lime.'],
      ['Sirve el queso cottage encima.', 'Top with the cottage cheese.'],
      ['Termina con el amaranto, las pepitas y canela para que queden crujientes.', 'Finish with the amaranth, pumpkin seeds and cinnamon so they stay crunchy.'],
    ]),
  recipe('egg-bean-burritos', ['Burritos de huevo y frijol', 'Egg and bean burritos'], { for: 'BD', cuisine: 'mexicana', min: 15, keeps: 2 },
    'flourTortilla:2C egg:2P whites:70P beans:90C spinach:40 tomato:60', ['Comino, chile y sal', 'Cumin, chili and salt'], [
      ['Cocina el jitomate picado con la espinaca 2 minutos.', 'Cook the diced tomato with the spinach for 2 minutes.'],
      ['Agrega los huevos batidos con las claras y mueve hasta que cuajen.', 'Add the beaten eggs and whites and stir until set.'],
      ['Machaca los frijoles con comino y úntalos en las tortillas calientes.', 'Mash the beans with cumin and spread them on the warm tortillas.'],
      ['Rellena, enrolla y dora 1 minuto por lado.', 'Fill, roll and brown for 1 minute per side.'],
    ]),
  recipe('apple-cinnamon-oats', ['Avena con manzana, canela y cacahuate', 'Apple cinnamon oatmeal with peanuts'], { for: 'B', cuisine: 'casera', min: 12, keeps: 3 },
    'oats:55C soyDrink:300P apple:0.5 peanuts:15F', CINNAMON, [
      ['Hierve la bebida de soya con la manzana en cubos y canela 4 minutos.', 'Simmer the soy drink with the diced apple and cinnamon for 4 minutes.'],
      ['Agrega la avena y cocina a fuego bajo, moviendo, 5 minutos.', 'Add the oats and cook over low heat, stirring, for 5 minutes.'],
      ['Sirve con los cacahuates picados.', 'Serve with the chopped peanuts.'],
    ]),
  recipe('chicken-avocado-sandwich', ['Sándwich de pollo y aguacate', 'Chicken and avocado sandwich'], { for: 'BDS', cuisine: 'casera', min: 12, keeps: 1 },
    'bread:2C chicken:110P avocado:35F tomato:60 lettuce:30', ['Limón, sal y pimienta', 'Lime, salt and pepper'], [
      ['Cocina el pollo en tiras a fuego medio-alto, de 3 a 4 minutos por lado.', 'Cook the chicken in strips over medium-high heat, 3 to 4 minutes per side.'],
      CHICKEN_DONE,
      ['Machaca el aguacate con limón y úntalo en el pan tostado.', 'Mash the avocado with lime and spread it on the toasted bread.'],
      ['Arma con el pollo, el jitomate y la lechuga.', 'Assemble with the chicken, tomato and lettuce.'],
    ]),

  recipe('bean-avocado-tostadas', ['Tostadas de frijol con aguacate y pepitas', 'Bean tostadas with avocado and pumpkin seeds'], { for: 'BDS', cuisine: 'mexicana', min: 8, keeps: 1 },
    'tostada:3C beans:150P avocado:30F pepitas:12P tomato:60 cabbage:30', ['Limón, chile y sal', 'Lime, chili and salt'], [
      ['Machaca los frijoles calientes con un poco de su caldo.', 'Mash the hot beans with a little of their broth.'],
      ['Úntalos en las tostadas y agrega la col rallada, el jitomate y el aguacate.', 'Spread them on the tostadas and add the shredded cabbage, tomato and avocado.'],
      ['Termina con las pepitas, limón y chile.', 'Finish with the pumpkin seeds, lime and chili.'],
    ]),
  recipe('quinoa-banana-breakfast', ['Quinoa cremosa con plátano y pepitas', 'Creamy quinoa with banana and pumpkin seeds'], { for: 'B', cuisine: 'casera', min: 18, keeps: 3 },
    'quinoa:55C banana:0.5 pepitas:22P chia:10F', ['Canela y vainilla', 'Cinnamon and vanilla'], [
      ['Enjuaga la quinoa y cuécela con canela y el triple de agua 15 minutos, hasta que quede cremosa.', 'Rinse the quinoa and simmer it with cinnamon in three times as much water for 15 minutes, until creamy.'],
      ['Agrega la chía y la vainilla; deja reposar 3 minutos.', 'Stir in the chia and vanilla; let it rest for 3 minutes.'],
      ['Sirve con el plátano en rodajas y las pepitas.', 'Serve with the sliced banana and pumpkin seeds.'],
    ]),
  recipe('fruit-amaranth-bowl', ['Fruta con amaranto, chía y pepitas', 'Fruit with amaranth, chia and pumpkin seeds'], { for: 'BS', cuisine: 'mexicana', min: 6, keeps: 1 },
    'papaya:150C banana:0.5 amaranth:25C pepitas:18P chia:6F', ['Limón', 'Lime'], [
      ['Corta la papaya y el plátano y báñalos con limón.', 'Cut the papaya and banana and dress them with lime.'],
      ['Agrega el amaranto, la chía y las pepitas justo antes de comer.', 'Add the amaranth, chia and pumpkin seeds right before eating.'],
    ]),

  // ---------- Comidas y cenas ----------
  recipe('chicken-rice-bowl', ['Bowl de pollo, arroz y verduras', 'Chicken, rice and vegetable bowl'], { for: 'LD', cuisine: 'casera', min: 25, keeps: 4 },
    'chicken:160P rice:60C broccoli:100 pepper:60 oliveOil:7.5F', ['Limón, ajo, paprika y sal', 'Lime, garlic, paprika and salt'], [
      COOK_RICE,
      ['Sazona el pollo con ajo, paprika, limón y sal; dóralo en la mitad del aceite de 5 a 6 minutos por lado.', 'Season the chicken with garlic, paprika, lime and salt; brown it in half the oil for 5 to 6 minutes per side.'],
      CHICKEN_DONE,
      ['Saltea el brócoli y el pimiento con el resto del aceite 4 minutos, para que queden crujientes.', 'Sauté the broccoli and bell pepper in the remaining oil for 4 minutes so they stay crisp.'],
      ['Sirve el pollo en rebanadas sobre el arroz con las verduras.', 'Slice the chicken and serve it over the rice with the vegetables.'],
    ]),
  recipe('salmon-potato-salad', ['Salmón con papa y ensalada fresca', 'Salmon with potato and fresh salad'], { for: 'LD', cuisine: 'mediterránea', min: 28, keeps: 2 },
    'salmon:160P potato:270C lettuce:60 tomato:80 cucumber:80 oliveOil:5F', ['Limón, eneldo, sal y pimienta', 'Lime, dill, salt and pepper'], [
      ['Cuece la papa en cubos en agua con sal 15 minutos, hasta que un tenedor entre fácil.', 'Boil the diced potato in salted water for 15 minutes, until a fork slides in easily.'],
      ['Sazona el salmón y cocínalo a fuego medio, 4 minutos por el lado de la piel y 3 por el otro.', 'Season the salmon and cook over medium heat, 4 minutes skin side down and 3 on the other side.'],
      ['Mezcla lechuga, jitomate y pepino con el aceite y limón.', 'Toss the lettuce, tomato and cucumber with the oil and lime.'],
      ['Sirve el salmón con la papa y la ensalada.', 'Serve the salmon with the potato and salad.'],
    ]),
  recipe('turkey-pasta', ['Pasta integral con pavo y tomate', 'Whole wheat pasta with turkey and tomato'], { for: 'LD', cuisine: 'italiana', min: 25, keeps: 4 },
    'pasta:70C turkey:150P tomato:220 zucchini:100 onion:40 parmesan:10F', ['Ajo, orégano, sal y pimienta', 'Garlic, oregano, salt and pepper'], [
      ['Cuece la pasta en agua con sal el tiempo que marca el paquete; guarda media taza del agua.', 'Cook the pasta in salted water for the time on the package; save half a cup of the water.'],
      ['Dora el pavo con la cebolla y el ajo, deshaciéndolo, unos 7 minutos.', 'Brown the turkey with the onion and garlic, breaking it up, about 7 minutes.'],
      ['Agrega el jitomate licuado, la calabacita y el orégano; cocina 8 minutos.', 'Add the blended tomato, zucchini and oregano; cook for 8 minutes.'],
      ['Mezcla con la pasta y un poco del agua; termina con el parmesano.', 'Toss with the pasta and a little of the water; finish with the parmesan.'],
    ]),
  recipe('tofu-quinoa-bowl', ['Bowl de tofu, quinoa y verduras', 'Tofu, quinoa and vegetable bowl'], { for: 'LD', cuisine: 'asiática', min: 25, keeps: 4 },
    'tofu:220P quinoa:55C broccoli:100 carrot:60 pepper:50 soySauce:10 oil:5F', ['Limón, ajo y paprika', 'Lime, garlic and paprika'], [
      ['Enjuaga la quinoa y cuécela tapada con el doble de agua 15 minutos.', 'Rinse the quinoa and simmer it covered in twice as much water for 15 minutes.'],
      ['Seca el tofu, córtalo en cubos y dóralo en el aceite sin moverlo mucho, unos 8 minutos.', 'Dry the tofu, cube it and brown it in the oil without moving it much, about 8 minutes.'],
      ['Agrega la zanahoria, el brócoli y el pimiento; saltea 4 minutos.', 'Add the carrot, broccoli and bell pepper; sauté for 4 minutes.'],
      ['Termina con la salsa de soya y limón, y sirve sobre la quinoa.', 'Finish with the soy sauce and lime, and serve over the quinoa.'],
    ]),
  recipe('lentil-tacos', ['Tacos de lenteja con aguacate', 'Lentil tacos with avocado'], { for: 'LD', cuisine: 'mexicana', min: 28, keeps: 4 },
    'lentils:75P tortilla:3C avocado:40F cabbage:60 tomato:80 onion:30', ['Comino, paprika, ajo, limón y sal', 'Cumin, paprika, garlic, lime and salt'], [
      ['Cuece las lentejas en agua 20 minutos, hasta que estén suaves pero enteras, y escúrrelas.', 'Boil the lentils for 20 minutes, until soft but whole, and drain them.'],
      ['Sofríe la cebolla y el jitomate con comino, paprika y ajo; agrega las lentejas y machaca un poco.', 'Sauté the onion and tomato with cumin, paprika and garlic; add the lentils and mash lightly.'],
      WARM_TORTILLAS,
      ['Arma los tacos con la col rallada, el aguacate y limón.', 'Assemble the tacos with the shredded cabbage, avocado and lime.'],
    ]),
  recipe('tuna-tostadas', ['Tostadas de atún con aguacate', 'Tuna tostadas with avocado'], { for: 'LDS', cuisine: 'mexicana', min: 10, keeps: 1 },
    'tuna:130P tostada:4C avocado:40F tomato:70 cucumber:60 onion:20 lime:1', ['Cilantro, chile y sal', 'Cilantro, chili and salt'], [
      ['Pica finos el jitomate, el pepino, la cebolla y el cilantro.', 'Finely dice the tomato, cucumber, onion and cilantro.'],
      ['Mezcla con el atún escurrido y el jugo de limón; prueba y ajusta la sal.', 'Mix with the drained tuna and lime juice; taste and adjust the salt.'],
      ['Reparte sobre las tostadas justo antes de comer y termina con el aguacate.', 'Spread over the tostadas right before eating and finish with the avocado.'],
    ]),
  recipe('chickpea-curry', ['Curry suave de garbanzo con arroz', 'Mild chickpea curry with rice'], { for: 'LD', cuisine: 'india', min: 28, level: 2, keeps: 4 },
    'chickpeas:220P rice:45C tomato:160 spinach:60 onion:40 coconutMilk:80F', ['Curry en polvo, ajo, jengibre y sal', 'Curry powder, garlic, ginger and salt'], [
      COOK_RICE,
      ['Sofríe la cebolla, el ajo y el jengibre 3 minutos; agrega el curry y mueve 30 segundos.', 'Sauté the onion, garlic and ginger for 3 minutes; add the curry powder and stir for 30 seconds.'],
      ['Incorpora el jitomate licuado, los garbanzos y la leche de coco; cocina a fuego bajo 12 minutos.', 'Add the blended tomato, chickpeas and coconut milk; simmer over low heat for 12 minutes.'],
      ['Agrega la espinaca al final y sirve con el arroz.', 'Stir in the spinach at the end and serve with the rice.'],
    ]),
  recipe('chicken-tinga', ['Tostadas de tinga de pollo', 'Chicken tinga tostadas'], { for: 'LD', cuisine: 'mexicana', min: 30, keeps: 4 },
    'chicken:140P tomato:150 onion:80 tostada:4C beans:60C lettuce:40 fresco:15F', ['Chile chipotle, ajo, orégano y sal', 'Chipotle chili, garlic, oregano and salt'], [
      ['Hierve el pollo en agua con sal y ajo 15 minutos y deshébralo.', 'Simmer the chicken in water with salt and garlic for 15 minutes and shred it.'],
      ['Sofríe la cebolla en plumas hasta que esté transparente.', 'Sauté the sliced onion until translucent.'],
      ['Agrega el jitomate licuado con chipotle y orégano; cuando hierva, incorpora el pollo y cocina 8 minutos.', 'Add the tomato blended with chipotle and oregano; once it boils, stir in the chicken and cook for 8 minutes.'],
      ['Unta frijoles en las tostadas y sirve con la tinga, la lechuga y el queso.', 'Spread beans on the tostadas and top with the tinga, lettuce and cheese.'],
    ]),
  recipe('beef-picadillo', ['Picadillo de res con verduras y arroz', 'Beef picadillo with vegetables and rice'], { for: 'LD', cuisine: 'mexicana', min: 30, keeps: 4 },
    'beef:140P potato:110C carrot:60 tomato:150 onion:40 rice:40C', ['Ajo, comino, laurel y sal', 'Garlic, cumin, bay leaf and salt'], [
      COOK_RICE,
      ['Dora la carne con la cebolla y el ajo hasta que no quede rosada, unos 6 minutos.', 'Brown the beef with the onion and garlic until no longer pink, about 6 minutes.'],
      ['Agrega la papa y la zanahoria en cubos pequeños; cocina 3 minutos.', 'Add the potato and carrot in small cubes; cook for 3 minutes.'],
      ['Vierte el jitomate licuado con comino y laurel; tapa y cocina 15 minutos.', 'Pour in the tomato blended with cumin and bay leaf; cover and cook for 15 minutes.'],
      ['Sirve con el arroz.', 'Serve with the rice.'],
    ]),
  recipe('steak-nopales', ['Bistec con nopales asados y frijoles', 'Steak with grilled cactus and beans'], { for: 'LD', cuisine: 'mexicana', min: 20, keeps: 2 },
    'steak:150P nopal:150 onion:40 beans:130C tortilla:2C avocado:20F', ['Limón, ajo, sal y pimienta', 'Lime, garlic, salt and pepper'], [
      ['Asa los nopales y la cebolla en un comal caliente, 4 minutos por lado.', 'Grill the cactus and onion on a hot griddle, 4 minutes per side.'],
      ['Sazona el bistec y ásalo a fuego alto de 2 a 3 minutos por lado; déjalo reposar 2 minutos.', 'Season the steak and sear over high heat for 2 to 3 minutes per side; rest for 2 minutes.'],
      ['Calienta los frijoles y las tortillas.', 'Heat the beans and tortillas.'],
      ['Sirve con el aguacate y limón.', 'Serve with the avocado and lime.'],
    ]),
  recipe('veracruz-tilapia', ['Tilapia a la veracruzana con arroz', 'Veracruz-style tilapia with rice'], { for: 'LD', cuisine: 'mexicana', min: 28, keeps: 2 },
    'tilapia:190P tomato:180 onion:50 pepper:50 rice:60C oliveOil:7.5F', ['Ajo, orégano, laurel y sal', 'Garlic, oregano, bay leaf and salt'], [
      COOK_RICE,
      ['Sofríe en el aceite la cebolla, el pimiento y el ajo 4 minutos.', 'Sauté the onion, bell pepper and garlic in the oil for 4 minutes.'],
      ['Agrega el jitomate picado, orégano y laurel; cocina 6 minutos hasta que espese.', 'Add the diced tomato, oregano and bay leaf; cook for 6 minutes until it thickens.'],
      ['Acomoda el pescado en la salsa, tapa y cocina 7 minutos, hasta que se separe en láminas.', 'Nestle the fish in the sauce, cover and cook for 7 minutes, until it flakes.'],
      ['Sirve con el arroz y la salsa.', 'Serve with the rice and sauce.'],
    ]),
  recipe('chicken-fajitas', ['Fajitas de pollo con pimiento', 'Chicken fajitas with bell pepper'], { for: 'LD', cuisine: 'mexicana', min: 20, keeps: 3 },
    'chicken:160P pepper:100 onion:60 tortilla:4C avocado:30F oil:2.5F lime:1', LIME_CUMIN, [
      ['Corta el pollo en tiras y sazónalo con comino, orégano, sal y la mitad del limón.', 'Cut the chicken into strips and season with cumin, oregano, salt and half the lime.'],
      ['Dóralo en el aceite a fuego alto 6 minutos y retíralo.', 'Brown it in the oil over high heat for 6 minutes and set aside.'],
      ['En el mismo sartén saltea el pimiento y la cebolla 4 minutos; regresa el pollo.', 'In the same pan sauté the bell pepper and onion for 4 minutes; return the chicken.'],
      ['Sirve con las tortillas calientes, el aguacate y el resto del limón.', 'Serve with the warm tortillas, avocado and remaining lime.'],
    ]),
  recipe('tlalpeno-soup', ['Caldo tlalpeño de pollo y garbanzo', 'Tlalpeño chicken and chickpea soup'], { for: 'LD', cuisine: 'mexicana', min: 35, keeps: 4 },
    'chicken:140P chickpeas:110C carrot:80 zucchini:80 tomato:80 rice:25C avocado:25F', ['Chile chipotle, ajo, epazote, limón y sal', 'Chipotle chili, garlic, epazote, lime and salt'], [
      ['Hierve el pollo en litro y medio de agua con ajo y sal 15 minutos; retíralo y deshébralo.', 'Simmer the chicken in 6 cups of water with garlic and salt for 15 minutes; remove and shred it.'],
      ['Agrega al caldo el jitomate licuado con chipotle, el arroz y la zanahoria; cocina 10 minutos.', 'Add the tomato blended with chipotle, the rice and carrot to the broth; cook for 10 minutes.'],
      ['Suma la calabacita, los garbanzos y el epazote; cocina 6 minutos más.', 'Add the zucchini, chickpeas and epazote; cook for 6 more minutes.'],
      ['Regresa el pollo y sirve con aguacate y limón.', 'Return the chicken and serve with avocado and lime.'],
    ]),
  recipe('chipotle-meatballs', ['Albóndigas al chipotle con arroz', 'Chipotle meatballs with rice'], { for: 'LD', cuisine: 'mexicana', min: 40, level: 2, keeps: 4 },
    'beef:145P oats:15 tomato:200 onion:40 zucchini:100 rice:45C', ['Chile chipotle, ajo, hierbabuena y sal', 'Chipotle chili, garlic, mint and salt'], [
      ['Mezcla la carne con la avena, ajo, hierbabuena y sal; forma bolitas del tamaño de una nuez.', 'Mix the beef with the oats, garlic, mint and salt; shape walnut-sized balls.'],
      ['Licúa el jitomate con la cebolla y el chipotle; hierve la salsa 5 minutos.', 'Blend the tomato with the onion and chipotle; simmer the sauce for 5 minutes.'],
      ['Agrega las albóndigas y la calabacita; tapa y cocina a fuego bajo 20 minutos.', 'Add the meatballs and zucchini; cover and simmer over low heat for 20 minutes.'],
      COOK_RICE,
    ]),
  recipe('green-enchiladas', ['Enchiladas verdes de pollo', 'Green chicken enchiladas'], { for: 'LD', cuisine: 'mexicana', min: 35, level: 2, keeps: 2 },
    'tortilla:4C chicken:140P tomatillo:200 onion:50 fresco:20F yogurt:50 lettuce:40', ['Chile serrano, ajo, cilantro y sal', 'Serrano chili, garlic, cilantro and salt'], [
      ['Hierve el pollo 15 minutos con ajo y sal; deshébralo.', 'Simmer the chicken with garlic and salt for 15 minutes; shred it.'],
      ['Hierve los tomates y el chile 6 minutos; licúalos con ajo, cilantro y un poco del caldo.', 'Boil the tomatillos and chili for 6 minutes; blend with garlic, cilantro and a little of the broth.'],
      ['Calienta las tortillas, rellénalas con el pollo y enróllalas.', 'Warm the tortillas, fill with the chicken and roll them up.'],
      ['Baña con la salsa caliente y termina con yogurt, queso, cebolla y lechuga.', 'Cover with the hot salsa and top with yogurt, cheese, onion and lettuce.'],
    ]),
  recipe('chicken-apple-salad', ['Ensalada de pollo, manzana y nuez', 'Chicken, apple and walnut salad'], { for: 'LD', cuisine: 'casera', min: 18, keeps: 1 },
    'chicken:150P lettuce:100 apple:0.5 walnuts:12F yogurt:60 bread:2C', ['Limón, mostaza, sal y pimienta', 'Lime, mustard, salt and pepper'], [
      ['Cocina el pollo a la plancha 5 minutos por lado y córtalo en tiras.', 'Grill the chicken for 5 minutes per side and slice it.'],
      CHICKEN_DONE,
      ['Mezcla el yogurt con limón, mostaza, sal y pimienta para el aderezo.', 'Mix the yogurt with lime, mustard, salt and pepper for the dressing.'],
      ['Combina la lechuga, la manzana y la nuez; agrega el pollo y el aderezo, y acompaña con el pan.', 'Toss the lettuce, apple and walnuts; add the chicken and dressing, and serve with the bread.'],
    ]),
  recipe('garlic-shrimp-rice', ['Camarones al ajo con arroz y brócoli', 'Garlic shrimp with rice and broccoli'], { for: 'LD', cuisine: 'casera', min: 22, keeps: 2 },
    'shrimp:190P rice:65C broccoli:130 oliveOil:10F lime:1', ['Ajo, perejil, sal y pimienta', 'Garlic, parsley, salt and pepper'], [
      COOK_RICE,
      ['Cuece el brócoli al vapor 4 minutos.', 'Steam the broccoli for 4 minutes.'],
      ['Dora el ajo en el aceite 30 segundos, agrega los camarones y cocina 2 minutos por lado, hasta que estén rosados.', 'Brown the garlic in the oil for 30 seconds, add the shrimp and cook for 2 minutes per side, until pink.'],
      ['Termina con limón y perejil, y sirve con el arroz y el brócoli.', 'Finish with lime and parsley, and serve with the rice and broccoli.'],
    ]),
  recipe('fish-tacos', ['Tacos de pescado con col', 'Fish tacos with cabbage'], { for: 'LD', cuisine: 'mexicana', min: 20, keeps: 1 },
    'tilapia:180P tortilla:4C cabbage:80 yogurt:40 avocado:35F oil:2.5F lime:1', ['Paprika, ajo, comino y sal', 'Paprika, garlic, cumin and salt'], [
      ['Sazona el pescado con paprika, ajo, comino y sal.', 'Season the fish with paprika, garlic, cumin and salt.'],
      ['Cocínalo en el aceite 3 minutos por lado, hasta que se separe en láminas.', 'Cook it in the oil for 3 minutes per side, until it flakes.'],
      ['Mezcla la col rallada con el yogurt, limón y sal.', 'Toss the shredded cabbage with the yogurt, lime and salt.'],
      ['Sirve en las tortillas calientes con la col y el aguacate.', 'Serve in the warm tortillas with the cabbage and avocado.'],
    ]),
  recipe('soy-picadillo', ['Picadillo de soya con papa y arroz', 'Soy picadillo with potato and rice'], { for: 'LD', cuisine: 'mexicana', min: 28, keeps: 4 },
    'soyMince:50P potato:90C carrot:60 tomato:180 onion:40 rice:35C oil:7.5F', ['Ajo, comino, laurel y sal', 'Garlic, cumin, bay leaf and salt'], [
      ['Hidrata la soya en agua caliente con sal 10 minutos y exprímela muy bien.', 'Soak the soy in hot salted water for 10 minutes and squeeze it out well.'],
      COOK_RICE,
      ['Dora la soya en el aceite con cebolla y ajo 5 minutos, para que tome sabor.', 'Brown the soy in the oil with onion and garlic for 5 minutes so it takes on flavor.'],
      ['Agrega la papa y la zanahoria en cubos y el jitomate licuado con comino; tapa y cocina 15 minutos.', 'Add the diced potato and carrot and the tomato blended with cumin; cover and cook for 15 minutes.'],
    ]),
  recipe('rice-beans-egg', ['Arroz con frijoles, huevo y espinaca', 'Rice and beans with egg and spinach'], { for: 'LD', cuisine: 'mexicana', min: 22, keeps: 3 },
    'rice:45C beans:140C egg:2P whites:80P spinach:50 tomato:80 oil:2.5F', ['Ajo, comino y sal', 'Garlic, cumin and salt'], [
      COOK_RICE,
      ['Sofríe el ajo y el jitomate picado 3 minutos; agrega los frijoles, comino y la espinaca.', 'Sauté the garlic and diced tomato for 3 minutes; add the beans, cumin and spinach.'],
      ['Cocina los huevos con las claras en el aceite hasta que la yema quede firme.', 'Cook the eggs and whites in the oil until the yolk is firm.'],
      ['Sirve el arroz con los frijoles y el huevo encima.', 'Serve the rice with the beans and top with the egg.'],
    ]),
  recipe('lentil-soup', ['Sopa de lentejas con verduras', 'Lentil and vegetable soup'], { for: 'LD', cuisine: 'casera', min: 35, keeps: 4 },
    'lentils:85P potato:100C carrot:60 tomato:100 onion:40 spinach:40 oliveOil:7.5F', ['Ajo, laurel, comino, limón y sal', 'Garlic, bay leaf, cumin, lime and salt'], [
      ['Sofríe en el aceite la cebolla, el ajo y la zanahoria 4 minutos.', 'Sauté the onion, garlic and carrot in the oil for 4 minutes.'],
      ['Agrega el jitomate licuado, comino y laurel; cocina 3 minutos.', 'Add the blended tomato, cumin and bay leaf; cook for 3 minutes.'],
      ['Incorpora las lentejas, la papa en cubos y un litro de agua; cocina 25 minutos hasta que estén suaves.', 'Add the lentils, diced potato and 4 cups of water; cook for 25 minutes until tender.'],
      ['Agrega la espinaca, ajusta la sal y sirve con limón.', 'Stir in the spinach, adjust the salt and serve with lime.'],
    ]),
  recipe('sheet-pan-chicken', ['Pollo al horno con camote y ejotes', 'Sheet-pan chicken with sweet potato and green beans'], { for: 'LD', cuisine: 'casera', min: 40, keeps: 4 },
    'thigh:180P sweetPotato:240C greenBeans:120 onion:50 oliveOil:5F', ['Ajo, romero, paprika y sal', 'Garlic, rosemary, paprika and salt'], [
      ['Precalienta el horno a 210 °C.', 'Preheat the oven to 410 °F.'],
      ['Mezcla el camote en cubos y la cebolla con el aceite, romero y sal; hornea 12 minutos.', 'Toss the diced sweet potato and onion with the oil, rosemary and salt; bake for 12 minutes.'],
      ['Agrega el pollo sazonado y los ejotes; hornea 22 minutos más.', 'Add the seasoned chicken and green beans; bake for 22 more minutes.'],
      CHICKEN_DONE,
    ]),
  recipe('pork-salsa-verde', ['Cerdo en salsa verde con calabacitas', 'Pork in green salsa with zucchini'], { for: 'LD', cuisine: 'mexicana', min: 35, keeps: 4 },
    'pork:155P tomatillo:180 zucchini:130 onion:40 beans:80C tortilla:3C oil:2.5F', ['Chile serrano, ajo, cilantro, comino y sal', 'Serrano chili, garlic, cilantro, cumin and salt'], [
      ['Corta el cerdo en cubos y dóralo en el aceite 6 minutos.', 'Dice the pork and brown it in the oil for 6 minutes.'],
      ['Licúa los tomates crudos con chile, ajo, cilantro y cebolla; viértelos sobre la carne.', 'Blend the raw tomatillos with chili, garlic, cilantro and onion; pour over the meat.'],
      ['Tapa y cocina a fuego bajo 18 minutos; agrega la calabacita los últimos 6.', 'Cover and simmer over low heat for 18 minutes; add the zucchini for the last 6.'],
      ['Sirve con los frijoles y las tortillas calientes.', 'Serve with the beans and warm tortillas.'],
    ]),
  recipe('zucchini-corn-panela', ['Calabacitas con elote y queso panela', 'Zucchini with corn and panela cheese'], { for: 'LD', cuisine: 'mexicana', min: 20, keeps: 3 },
    'zucchini:200 corn:80C tomato:120 onion:40 panela:90P beans:100C tortilla:2C', ['Ajo, epazote y sal', 'Garlic, epazote and salt'], [
      ['Sofríe la cebolla, el ajo y el jitomate picados 4 minutos.', 'Sauté the diced onion, garlic and tomato for 4 minutes.'],
      ['Agrega la calabacita y el elote con un chorrito de agua; tapa y cocina 8 minutos.', 'Add the zucchini and corn with a splash of water; cover and cook for 8 minutes.'],
      ['Incorpora el queso en cubos y el epazote; apaga y deja reposar 2 minutos.', 'Stir in the diced cheese and epazote; turn off the heat and rest for 2 minutes.'],
      ['Acompaña con los frijoles y las tortillas.', 'Serve with the beans and tortillas.'],
    ]),
  recipe('tuna-pasta-salad', ['Ensalada de pasta con atún y elote', 'Tuna and corn pasta salad'], { for: 'LD', cuisine: 'casera', min: 18, keeps: 3 },
    'pasta:60C tuna:130P corn:50C cucumber:80 tomato:80 yogurt:50 oliveOil:5F', ['Limón, mostaza, perejil, sal y pimienta', 'Lime, mustard, parsley, salt and pepper'], [
      ['Cuece la pasta en agua con sal, escúrrela y enfríala con agua.', 'Cook the pasta in salted water, drain it and cool it under water.'],
      ['Mezcla el yogurt, el aceite, limón y mostaza para el aderezo.', 'Mix the yogurt, oil, lime and mustard for the dressing.'],
      ['Combina la pasta con el atún, el elote, el pepino, el jitomate y el aderezo.', 'Toss the pasta with the tuna, corn, cucumber, tomato and dressing.'],
      ['Refrigera 10 minutos si puedes: sabe mejor.', 'Chill for 10 minutes if you can: it tastes better.'],
    ]),
  recipe('chicken-wraps', ['Wraps de pollo con aderezo de yogurt', 'Chicken wraps with yogurt dressing'], { for: 'LD', cuisine: 'casera', min: 18, keeps: 1 },
    'flourTortilla:2C chicken:140P lettuce:60 tomato:70 avocado:30F yogurt:50', ['Limón, ajo, paprika y sal', 'Lime, garlic, paprika and salt'], [
      ['Cocina el pollo en tiras con paprika y sal a fuego medio-alto, unos 7 minutos.', 'Cook the chicken strips with paprika and salt over medium-high heat, about 7 minutes.'],
      ['Mezcla el yogurt con ajo, limón y sal.', 'Mix the yogurt with garlic, lime and salt.'],
      ['Calienta las tortillas, úntalas con el aderezo y rellena con el pollo, la lechuga, el jitomate y el aguacate.', 'Warm the tortillas, spread with the dressing and fill with the chicken, lettuce, tomato and avocado.'],
      ['Enrolla apretado y corta a la mitad.', 'Roll tightly and cut in half.'],
    ]),
  recipe('poblano-tacos', ['Tacos de rajas con elote y panela', 'Poblano, corn and panela tacos'], { for: 'LD', cuisine: 'mexicana', min: 25, keeps: 3 },
    'poblano:130 onion:50 corn:60C panela:90P yogurt:70P tortilla:3C', ['Ajo y sal', 'Garlic and salt'], [
      ['Asa los chiles en el comal hasta que la piel se tueste; suda 5 minutos en una bolsa, pela y corta en rajas.', 'Roast the peppers on a griddle until charred; steam for 5 minutes in a bag, peel and cut into strips.'],
      ['Saltea la cebolla con ajo 3 minutos; agrega las rajas y el elote 4 minutos más.', 'Sauté the onion with garlic for 3 minutes; add the pepper strips and corn for 4 more minutes.'],
      ['Apaga el fuego e incorpora el yogurt y el queso en cubos, para que no se corten.', 'Turn off the heat and stir in the yogurt and diced cheese so they don’t curdle.'],
      ['Sirve en las tortillas calientes.', 'Serve in the warm tortillas.'],
    ]),
  recipe('mediterranean-chickpeas', ['Ensalada mediterránea de garbanzo', 'Mediterranean chickpea salad'], { for: 'LD', cuisine: 'mediterránea', min: 12, keeps: 3 },
    'chickpeas:230P cucumber:100 tomato:100 pepper:50 onion:20 oliveOil:7.5F bread:1C', ['Limón, orégano, perejil, sal y pimienta', 'Lime, oregano, parsley, salt and pepper'], [
      ['Enjuaga y escurre los garbanzos.', 'Rinse and drain the chickpeas.'],
      ['Pica el pepino, el jitomate, el pimiento y la cebolla del mismo tamaño.', 'Dice the cucumber, tomato, bell pepper and onion to the same size.'],
      ['Mezcla todo con el aceite, limón y orégano; deja reposar 5 minutos.', 'Toss everything with the oil, lime and oregano; let it rest for 5 minutes.'],
      ['Acompaña con el pan tostado.', 'Serve with the toasted bread.'],
    ]),
  recipe('tofu-fajitas', ['Fajitas de tofu con pimiento', 'Tofu fajitas with bell pepper'], { for: 'LD', cuisine: 'mexicana', min: 22, keeps: 3 },
    'tofu:230P pepper:100 onion:60 tortilla:4C avocado:20F lime:1', LIME_CUMIN, [
      ['Seca el tofu, córtalo en bastones y sazónalo con comino, orégano y sal.', 'Dry the tofu, cut it into sticks and season with cumin, oregano and salt.'],
      ['Dóralo en un sartén antiadherente bien caliente, unos 8 minutos, volteándolo una vez.', 'Brown it in a very hot nonstick pan, about 8 minutes, turning once.'],
      ['Agrega el pimiento y la cebolla; saltea 4 minutos y termina con limón.', 'Add the bell pepper and onion; sauté for 4 minutes and finish with lime.'],
      ['Sirve con las tortillas calientes y el aguacate.', 'Serve with the warm tortillas and avocado.'],
    ]),
  recipe('lentil-bolognese', ['Espagueti con boloñesa de lentejas', 'Spaghetti with lentil bolognese'], { for: 'LD', cuisine: 'italiana', min: 32, keeps: 4 },
    'pasta:55C lentils:60P tomato:220 carrot:50 onion:40 oliveOil:7.5F', ['Ajo, orégano, albahaca y sal', 'Garlic, oregano, basil and salt'], [
      ['Cuece las lentejas en agua 20 minutos y escúrrelas.', 'Boil the lentils for 20 minutes and drain them.'],
      ['Mientras, sofríe en el aceite la cebolla, la zanahoria rallada y el ajo 5 minutos.', 'Meanwhile, sauté the onion, grated carrot and garlic in the oil for 5 minutes.'],
      ['Agrega el jitomate licuado y las hierbas; cocina 10 minutos e incorpora las lentejas.', 'Add the blended tomato and herbs; cook for 10 minutes and stir in the lentils.'],
      ['Sirve sobre la pasta recién cocida.', 'Serve over the freshly cooked pasta.'],
    ]),
  recipe('mushroom-quesadillas', ['Quesadillas de champiñón con frijoles', 'Mushroom quesadillas with beans'], { for: 'BD', cuisine: 'mexicana', min: 14, keeps: 1 },
    'tortilla:3C oaxaca:60P mushroom:100 spinach:40 beans:120C', ['Ajo, epazote y sal', 'Garlic, epazote and salt'], [
      ['Saltea los champiñones con ajo hasta que se evapore su agua; agrega la espinaca.', 'Sauté the mushrooms with garlic until their water evaporates; add the spinach.'],
      ['Reparte el queso y los champiñones en las tortillas y dóblalas.', 'Divide the cheese and mushrooms among the tortillas and fold.'],
      ['Calienta en el comal 2 minutos por lado, hasta que el queso se derrita.', 'Heat on the griddle for 2 minutes per side, until the cheese melts.'],
      ['Acompaña con los frijoles.', 'Serve with the beans.'],
    ]),
  recipe('chicken-vegetable-soup', ['Sopa de pollo con verduras', 'Chicken vegetable soup'], { for: 'LD', cuisine: 'casera', min: 35, keeps: 4 },
    'thigh:150P potato:130C carrot:80 chayote:100 zucchini:80 rice:25C', ['Ajo, cebolla, cilantro, limón y sal', 'Garlic, onion, cilantro, lime and salt'], [
      ['Hierve el pollo en litro y medio de agua con ajo, cebolla y sal 15 minutos.', 'Simmer the chicken in 6 cups of water with garlic, onion and salt for 15 minutes.'],
      ['Agrega el arroz, la papa y la zanahoria en cubos; cocina 10 minutos.', 'Add the rice and the diced potato and carrot; cook for 10 minutes.'],
      ['Suma el chayote y la calabacita; cocina 8 minutos más.', 'Add the chayote and zucchini; cook for 8 more minutes.'],
      ['Deshebra el pollo, regrésalo al caldo y sirve con cilantro y limón.', 'Shred the chicken, return it to the broth and serve with cilantro and lime.'],
    ]),
  recipe('beef-broccoli', ['Res salteada con brócoli y arroz', 'Beef and broccoli stir-fry with rice'], { for: 'LD', cuisine: 'asiática', min: 22, keeps: 3 },
    'steak:150P broccoli:150 carrot:50 rice:60C soySauce:15 oil:2.5F', ['Ajo, jengibre y pimienta', 'Garlic, ginger and pepper'], [
      COOK_RICE,
      ['Corta la carne en tiras delgadas y mézclala con la mitad de la salsa de soya, ajo y jengibre.', 'Slice the beef thinly and mix with half the soy sauce, garlic and ginger.'],
      ['Saltéala en el aceite a fuego muy alto 3 minutos y retírala.', 'Stir-fry it in the oil over very high heat for 3 minutes and set aside.'],
      ['Saltea el brócoli y la zanahoria con dos cucharadas de agua 4 minutos; regresa la carne con el resto de la soya.', 'Stir-fry the broccoli and carrot with two tablespoons of water for 4 minutes; return the beef with the remaining soy sauce.'],
      ['Sirve sobre el arroz.', 'Serve over the rice.'],
    ]),
  recipe('soy-burrito-bowl', ['Bowl de soya, arroz y frijol', 'Soy, rice and bean burrito bowl'], { for: 'LD', cuisine: 'mexicana', min: 25, keeps: 4 },
    'soyMince:45P rice:35C beans:100C corn:40 tomato:80 lettuce:40 avocado:30F', ['Comino, paprika, ajo, limón y sal', 'Cumin, paprika, garlic, lime and salt'], [
      ['Hidrata la soya en agua caliente con sal 10 minutos y exprímela muy bien.', 'Soak the soy in hot salted water for 10 minutes and squeeze it out well.'],
      COOK_RICE,
      ['Dora la soya en un sartén antiadherente con comino, paprika y ajo 6 minutos.', 'Brown the soy in a nonstick pan with cumin, paprika and garlic for 6 minutes.'],
      ['Arma el bowl con el arroz, los frijoles, la soya, el elote, el jitomate, la lechuga y el aguacate.', 'Build the bowl with the rice, beans, soy, corn, tomato, lettuce and avocado.'],
    ]),

  recipe('bean-corn-chili', ['Chili de frijol con elote', 'Bean and corn chili'], { for: 'LD', cuisine: 'mexicana', min: 25, keeps: 4 },
    'beans:200P lentils:35P corn:70C tomato:200 pepper:60 onion:40 avocado:30F tortilla:2C', ['Comino, chile en polvo, ajo y sal', 'Cumin, chili powder, garlic and salt'], [
      ['Cuece las lentejas en agua 18 minutos y escúrrelas.', 'Boil the lentils for 18 minutes and drain them.'],
      ['Mientras, sofríe la cebolla, el pimiento y el ajo 4 minutos; agrega comino y chile.', 'Meanwhile, sauté the onion, bell pepper and garlic for 4 minutes; add cumin and chili.'],
      ['Incorpora el jitomate licuado, los frijoles, las lentejas y el elote; cocina 12 minutos hasta que espese.', 'Add the blended tomato, beans, lentils and corn; cook for 12 minutes until thick.'],
      ['Sirve con el aguacate y las tortillas calientes.', 'Serve with the avocado and warm tortillas.'],
    ]),
  recipe('lentils-rice-vegetables', ['Arroz con lentejas y verduras', 'Rice with lentils and vegetables'], { for: 'LD', cuisine: 'casera', min: 30, keeps: 4 },
    'lentils:75P rice:40C carrot:60 broccoli:80 onion:50 oliveOil:7.5F', ['Ajo, comino, limón y sal', 'Garlic, cumin, lime and salt'], [
      ['Dora la cebolla en plumas en el aceite a fuego medio 8 minutos, hasta que se caramelice.', 'Brown the sliced onion in the oil over medium heat for 8 minutes, until caramelized.'],
      ['Agrega ajo, comino, las lentejas y tres tazas de agua; cocina 10 minutos.', 'Add garlic, cumin, the lentils and 3 cups of water; cook for 10 minutes.'],
      ['Suma el arroz enjuagado y la zanahoria; tapa y cocina a fuego bajo 15 minutos.', 'Add the rinsed rice and carrot; cover and simmer over low heat for 15 minutes.'],
      ['Agrega el brócoli los últimos 5 minutos y termina con limón.', 'Add the broccoli for the last 5 minutes and finish with lime.'],
    ]),

  // ---------- Colaciones ----------
  recipe('greek-yogurt-fruit', ['Yogurt griego con fruta y semillas', 'Greek yogurt with fruit and seeds'], { for: 'BS', cuisine: 'casera', min: 4, keeps: 1 },
    'yogurt:200P strawberry:130C chia:8F honey:5C', null, [
      ['Lava y desinfecta las fresas; pártelas a la mitad.', 'Wash the strawberries well and halve them.'],
      ['Sirve el yogurt con la fruta, la chía y la miel.', 'Serve the yogurt with the fruit, chia and honey.'],
    ]),
  recipe('hummus-toast', ['Tostadas de hummus y vegetales', 'Hummus and vegetable toast'], { for: 'SBD', cuisine: 'mediterránea', min: 7, keeps: 1 },
    'bread:2C hummus:60F tomato:60 cucumber:50', ['Limón y paprika', 'Lime and paprika'], [
      ['Tuesta el pan hasta que quede firme.', 'Toast the bread until firm.'],
      ['Unta el hummus y acomoda el jitomate y el pepino en rebanadas.', 'Spread the hummus and layer the sliced tomato and cucumber.'],
      ['Termina con limón y paprika.', 'Finish with lime and paprika.'],
    ]),
  recipe('apple-peanut-butter', ['Manzana con crema de cacahuate', 'Apple with peanut butter'], { for: 'S', cuisine: 'casera', min: 3, keeps: 1 },
    'apple:1C peanutButter:16F', CINNAMON, [
      ['Corta la manzana en gajos.', 'Cut the apple into wedges.'],
      ['Sírvela con la crema de cacahuate y canela.', 'Serve with the peanut butter and cinnamon.'],
    ]),
  recipe('jicama-peanuts', ['Jícama y pepino con cacahuates', 'Jicama and cucumber with peanuts'], { for: 'S', cuisine: 'mexicana', min: 6, keeps: 2 },
    'jicama:180C cucumber:120 peanuts:20F lime:1', ['Chile en polvo y sal', 'Chili powder and salt'], [
      ['Pela la jícama y córtala en bastones junto con el pepino.', 'Peel the jicama and cut it into sticks along with the cucumber.'],
      ['Baña con limón y chile en polvo, y acompaña con los cacahuates.', 'Dress with lime and chili powder, and serve with the peanuts.'],
    ]),
  recipe('banana-yogurt-amaranth', ['Plátano con yogurt y amaranto', 'Banana with yogurt and amaranth'], { for: 'S', cuisine: 'casera', min: 4, keeps: 1 },
    'yogurt:170P banana:0.5C amaranth:12C', CINNAMON, [
      ['Rebana el plátano sobre el yogurt.', 'Slice the banana over the yogurt.'],
      ['Agrega el amaranto y canela justo antes de comer.', 'Add the amaranth and cinnamon right before eating.'],
    ]),
  recipe('boiled-eggs-fruit', ['Huevos cocidos con manzana', 'Hard-boiled eggs with apple'], { for: 'S', cuisine: 'casera', min: 12, keeps: 4 },
    'egg:2P apple:0.5C', ['Sal y chile en polvo', 'Salt and chili powder'], [
      ['Hierve los huevos 10 minutos y enfríalos en agua con hielo.', 'Boil the eggs for 10 minutes and cool them in ice water.'],
      ['Pélalos, sazónalos y acompáñalos con la fruta.', 'Peel, season and serve them with the fruit.'],
    ]),
  recipe('popcorn-peanuts', ['Palomitas naturales con cacahuates', 'Homemade popcorn with peanuts'], { for: 'S', cuisine: 'casera', min: 7, keeps: 2 },
    'popcorn:25C peanuts:18F', ['Sal o chile en polvo', 'Salt or chili powder'], [
      ['Pon el maíz en una olla con tapa a fuego medio y muévela hasta que dejen de tronar, unos 4 minutos.', 'Put the kernels in a covered pot over medium heat and shake until the popping stops, about 4 minutes.'],
      ['Sazona y mezcla con los cacahuates.', 'Season and mix with the peanuts.'],
    ]),
  recipe('soy-banana-shake', ['Batido de soya y plátano', 'Soy banana shake'], { for: 'S', cuisine: 'casera', min: 4, keeps: 1 },
    'soyDrink:300P banana:0.5C tofu:60P peanutButter:8F', ['Canela o cacao sin azúcar', 'Cinnamon or unsweetened cocoa'], [
      ['Licúa todo con hielo 1 minuto, hasta que quede espumoso.', 'Blend everything with ice for 1 minute, until frothy.'],
      ['Tómalo recién hecho.', 'Drink it fresh.'],
    ]),
  recipe('chili-lime-edamame', ['Edamames con limón y chile', 'Chili lime edamame'], { for: 'S', cuisine: 'asiática', min: 6, keeps: 3 },
    'edamame:140P lime:1', ['Chile en polvo y sal', 'Chili powder and salt'], [
      ['Hierve los edamames 4 minutos y escúrrelos.', 'Boil the edamame for 4 minutes and drain.'],
      ['Sazona con limón, chile y sal.', 'Season with lime, chili and salt.'],
    ]),
  recipe('cottage-pineapple', ['Queso cottage con piña', 'Cottage cheese with pineapple'], { for: 'S', cuisine: 'casera', min: 4, keeps: 2 },
    'cottage:160P pineapple:140C pepitas:6F', CINNAMON, [
      ['Corta la piña en cubos.', 'Dice the pineapple.'],
      ['Sírvela con el queso cottage, las pepitas y canela.', 'Serve it with the cottage cheese, pumpkin seeds and cinnamon.'],
    ]),
  recipe('bean-panela-tostadas', ['Tostadas de frijol con queso panela', 'Bean and panela cheese tostadas'], { for: 'SD', cuisine: 'mexicana', min: 8, keeps: 1 },
    'tostada:2C beans:90C panela:45P lettuce:30 tomato:40', ['Orégano y salsa al gusto', 'Oregano and salsa to taste'], [
      ['Machaca y calienta los frijoles.', 'Mash and heat the beans.'],
      ['Úntalos en las tostadas y cubre con lechuga, jitomate y queso.', 'Spread them on the tostadas and top with lettuce, tomato and cheese.'],
    ]),
];

export const RECIPE_BY_ID: ReadonlyMap<string, Recipe> = new Map(RECIPES.map((item) => [item.id, item]));
