/**
 * Genera con fal.ai las fotos de recetas que todavía no existen en la app.
 *   pnpm --filter @vitamate/api images:meals            solo las que faltan
 *   pnpm --filter @vitamate/api images:meals -- id id   rehace esas recetas
 * Usa FAL_KEY de apps/api/.env; cada foto tiene costo en esa cuenta.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { fal } from '@fal-ai/client';
import { FOODS, FOOD_ENGLISH, RECIPES, RECIPE_ENGLISH, type Recipe } from '@vitamate/domain';
import dotenv from 'dotenv';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
if (!process.env.FAL_KEY) throw new Error('FAL_KEY no está configurada en apps/api/.env.');
fal.config({ credentials: process.env.FAL_KEY });
const model = process.env.FAL_MEAL_IMAGE_MODEL ?? 'fal-ai/nano-banana';
const cwebp = process.env.CWEBP_BIN ?? '/opt/homebrew/bin/cwebp';
const folder = fileURLToPath(new URL('../../app/public/media/meals/', import.meta.url));

/** Cómo se ve servido cada platillo cuando el nombre no basta. */
const LOOK: Record<string, string> = {
  'oats-berries-yogurt': 'A bowl of creamy oatmeal topped with a spoonful of thick Greek yogurt, mixed raspberries, blueberries and blackberries, walnut pieces and cinnamon.',
  'tofu-oats-berries': 'A bowl of smooth creamy vegan oatmeal topped with strawberries, blueberries and a swirl of peanut butter, dusted with cinnamon. No yogurt.',
  'eggs-beans-tortilla': 'Soft scrambled eggs with whole cooked pinto beans, two corn tortillas, fresh pico de gallo and a few avocado slices.',
  'chicken-rice-bowl': 'A bowl of white rice topped with sliced golden grilled chicken breast, broccoli florets, red bell pepper strips and a lime wedge.',
  'salmon-potato-salad': 'A pan-seared pink-orange salmon fillet with boiled potato cubes with dill, and a green salad of lettuce, tomato and cucumber, with a lemon wedge.',
  'turkey-pasta': 'Whole wheat short pasta with ground turkey, tomato sauce and zucchini pieces, sprinkled with grated parmesan.',
  'tofu-quinoa-bowl': 'A bowl of quinoa with golden browned tofu cubes, broccoli florets, carrot slices and red bell pepper strips.',
  'lentil-tacos': 'Three soft corn tortilla tacos filled with seasoned brown lentils, shredded purple cabbage, diced tomato and avocado slices, with lime wedges.',
  'greek-yogurt-fruit': 'A bowl of thick white Greek yogurt topped with halved fresh strawberries, chia seeds and a thread of honey. No egg.',
  'hummus-toast': 'Two slices of toasted whole wheat bread spread with creamy beige hummus, topped with tomato slices and cucumber slices, dusted with paprika.',
  'tuna-tostadas': 'Three crisp flat round corn tostadas topped with flaked canned tuna mixed with diced tomato, cucumber, onion and cilantro, with avocado slices and a lime wedge. No shrimp.',
  'chickpea-curry': 'A bowl of mild creamy yellow-orange chickpea curry with spinach next to white rice.',
  'nopales-egg-scramble': 'Scrambled eggs mixed with diced green nopal cactus, tomato and onion, a side of whole cooked pinto beans and two folded corn tortillas.',
  'green-chilaquiles': 'Chilaquiles verdes: triangular corn tortilla chips coated in green tomatillo salsa, topped with shredded white chicken, a drizzle of yogurt, crumbled fresh white cheese, thin onion rings and cilantro.',
  'molletes': 'Two open-faced halves of a toasted bolillo roll spread with refried beans, covered with softened slices of white panela cheese and topped with fresh pico de gallo.',
  'oat-banana-pancakes': 'A small stack of golden oat pancakes with banana slices, a spoonful of thick Greek yogurt and a thread of honey.',
  'spinach-mushroom-omelette': 'A folded omelette filled with spinach, browned mushrooms and white panela cheese, with two slices of whole wheat toast.',
  'banana-oat-smoothie': 'A tall clear glass of creamy pale beige banana oat smoothie dusted with cinnamon, with half a banana and a few oats beside it.',
  'chia-mango-pudding': 'A clear glass with chia seed pudding in creamy soy milk topped with bright diced mango and puffed amaranth.',
  'mexican-tofu-scramble': 'Crumbled golden tofu scramble with tomato, onion and cilantro, whole cooked black beans, avocado slices and two corn tortillas.',
  'papaya-cottage': 'A bowl of diced orange papaya topped with cottage cheese, puffed amaranth and green pumpkin seeds.',
  'egg-bean-burritos': 'Two small whole wheat flour tortilla burritos, one cut in half showing scrambled egg, refried beans, spinach and tomato.',
  'apple-cinnamon-oats': 'A bowl of creamy oatmeal topped with diced cooked apple, chopped peanuts and cinnamon.',
  'chicken-avocado-sandwich': 'A whole wheat toast sandwich cut in half with grilled chicken strips, mashed avocado, tomato slices and lettuce.',
  'chicken-tinga': 'Three crisp flat round corn tostadas spread with beans and topped with shredded chicken tinga in red chipotle tomato sauce with onion, shredded lettuce and crumbled white cheese.',
  'beef-picadillo': 'Mexican picadillo: lean ground beef stewed in tomato sauce with small cubes of potato and carrot, next to white rice.',
  'steak-nopales': 'A thin grilled beef steak with whole grilled green nopal cactus paddles showing char marks, grilled onion, a small bowl of whole beans, avocado slices and corn tortillas.',
  'veracruz-tilapia': 'A white tilapia fillet covered in chunky tomato, onion and bell pepper Veracruz sauce, next to white rice.',
  'chicken-fajitas': 'Chicken strips sautéed with red and green bell pepper strips and onion, corn tortillas, avocado slices and lime wedges.',
  'tlalpeno-soup': 'A deep bowl of clear reddish chipotle chicken broth with shredded chicken, chickpeas, carrot, zucchini and avocado slices, with a lime wedge.',
  'chipotle-meatballs': 'Beef meatballs in smooth red chipotle tomato sauce with zucchini slices, next to white rice.',
  'green-enchiladas': 'Rolled corn tortilla enchiladas filled with shredded chicken, fully covered in green tomatillo salsa, with yogurt drizzle, crumbled white cheese, onion rings and lettuce.',
  'chicken-apple-salad': 'A green lettuce salad with sliced grilled chicken breast, thin apple slices, walnuts and a light yogurt dressing, with two slices of whole wheat bread.',
  'garlic-shrimp-rice': 'Pink garlic shrimp with parsley, white rice, steamed broccoli florets and a lime wedge.',
  'fish-tacos': 'Three soft corn tortilla tacos with pan-seared white fish pieces, shredded cabbage with yogurt dressing and avocado, with lime wedges.',
  'soy-picadillo': 'Vegan picadillo of browned textured soy protein crumbles in tomato sauce with small cubes of potato and carrot, next to white rice.',
  'rice-beans-egg': 'White rice with stewed whole beans, spinach and tomato, topped with a well-done fried egg with a pale, fully set opaque yolk, not runny.',
  'lentil-soup': 'A deep bowl of brown lentil soup with potato and carrot cubes and spinach.',
  'sheet-pan-chicken': 'Roasted boneless chicken thigh pieces with paprika, roasted orange sweet potato cubes and green beans.',
  'pork-salsa-verde': 'Cubes of pork loin stewed in green tomatillo salsa with zucchini pieces, a side of whole beans and folded corn tortillas.',
  'zucchini-corn-panela': 'Mexican calabacitas: sautéed diced zucchini with yellow corn kernels and tomato, with cubes of white panela cheese, whole beans and corn tortillas.',
  'tuna-pasta-salad': 'Cold whole wheat short pasta salad with flaked tuna, corn kernels, diced cucumber and tomato in a light yogurt dressing.',
  'chicken-wraps': 'A whole wheat tortilla wrap cut in half showing grilled chicken, lettuce, tomato and avocado, with a small cup of yogurt dressing.',
  'poblano-tacos': 'Three soft corn tortilla tacos filled with roasted poblano pepper strips, corn kernels, onion and cubes of white panela cheese in light cream.',
  'mediterranean-chickpeas': 'A bowl of chickpea salad with diced cucumber, tomato, red bell pepper, onion and parsley, with a slice of toasted whole wheat bread.',
  'tofu-fajitas': 'Browned tofu sticks sautéed with red and green bell pepper strips and onion, corn tortillas, avocado slices and lime wedges.',
  'lentil-bolognese': 'Whole wheat spaghetti topped with thick tomato and brown lentil bolognese with basil.',
  'mushroom-quesadillas': 'Three folded corn tortilla quesadillas with melted white cheese, mushrooms and spinach showing, with a small bowl of whole beans.',
  'chicken-vegetable-soup': 'A deep bowl of clear chicken broth with shredded chicken, potato, carrot, chayote and zucchini cubes, a little rice and cilantro.',
  'beef-broccoli': 'Thin beef strips stir-fried with broccoli florets and carrot slices in glossy soy sauce over white rice.',
  'soy-burrito-bowl': 'A bowl with white rice, black beans, seasoned browned textured soy crumbles, corn kernels, diced tomato, lettuce and avocado slices, arranged in sections.',
  'apple-peanut-butter': 'Apple wedges on a small plate with a small bowl of peanut butter dusted with cinnamon.',
  'jicama-peanuts': 'White jicama sticks and cucumber sticks sprinkled with red chili powder, lime wedges and a small bowl of peanuts.',
  'banana-yogurt-amaranth': 'A bowl of thick Greek yogurt with banana slices, puffed amaranth and cinnamon.',
  'boiled-eggs-fruit': 'Two hard-boiled eggs cut in half with fully set, solid, pale yellow opaque yolks (cooked 12 minutes, not runny), sprinkled with chili powder, next to apple slices.',
  'popcorn-peanuts': 'A bowl of plain white homemade popcorn mixed with peanuts.',
  'soy-banana-shake': 'A tall clear glass of frothy pale banana soy shake dusted with cocoa, with banana slices beside it.',
  'chili-lime-edamame': 'A bowl of loose shelled bright green edamame beans, without any pods, sprinkled with red chili powder, with lime wedges.',
  'cottage-pineapple': 'A bowl of cottage cheese topped with fresh pineapple cubes, green pumpkin seeds and cinnamon.',
  'bean-panela-tostadas': 'Two crisp flat round corn tostadas spread with refried beans, topped with shredded lettuce, tomato and slices of white panela cheese.',
};

const file = (id: string) => join(folder, `${id}.webp`);
function prompt(recipe: Recipe): string {
  const visible = recipe.ingredients.filter(({ food }) => !['oil', 'oliveOil'].includes(food)).map(({ food }) => FOOD_ENGLISH[FOODS[food].name].replace(/ \(.*\)/, ''));
  return [
    `Premium editorial food photograph of ${RECIPE_ENGLISH[recipe.name]}, homemade Mexican kitchen style.`,
    LOOK[recipe.id] ?? `Visible ingredients: ${visible.join(', ')}.`,
    'Single realistic serving in matte ceramic tableware, appetizing but credible portion, natural daylight, warm off-white stone table, subtle dark forest green napkin, top-front 45 degree camera angle.',
    'No people, no hands, no text, no typography, no logo, no watermark, no packaging, no duplicate plates, no unrealistic garnish.',
  ].join(' ');
}

const asked = process.argv.slice(2).filter((value) => value !== '--');
const pending = RECIPES.filter(({ id }) => (asked.length ? asked.includes(id) : !existsSync(file(id))));
const temporary = await mkdtemp(join(tmpdir(), 'vitamate-meals-'));
let failed = 0;
async function generate(recipe: Recipe) {
  const shape = model.includes('banana') ? { aspect_ratio: '1:1' } : { image_size: 'square_hd' };
  const { data } = await fal.subscribe(model, { input: { prompt: prompt(recipe), ...shape, num_images: 1, output_format: 'png' } });
  const url = (data as { images?: Array<{ url?: string }> }).images?.[0]?.url;
  if (!url) throw new Error('sin imagen');
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new Error(`descarga ${response.status}`);
  const source = join(temporary, `${recipe.id}.png`);
  await writeFile(source, new Uint8Array(await response.arrayBuffer()));
  await promisify(execFile)(cwebp, [source, '-resize', '720', '0', '-q', '72', '-m', '6', '-metadata', 'none', '-o', file(recipe.id)]);
  console.log(`${recipe.id}: lista`);
}
const queue = [...pending];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { id } = next;
    await generate(next).catch((error: unknown) => { failed += 1; console.error(`${id}: ${error instanceof Error ? error.message : 'error'}`); });
  }
}));
await rm(temporary, { recursive: true, force: true });
console.log(`${pending.length - failed} de ${pending.length} fotos.`);
process.exitCode = failed ? 1 : 0;
