import { closestRecipeId, RECIPES, type MealPlanOption } from '@vitamate/domain';

function staticAsset(path: string) {
  const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
  return `${base}${path}`;
}

/** Una foto por receta del recetario; una prueba revisa que no falte ninguna. */
export const mealImageUrls: Record<string, string> = Object.fromEntries(RECIPES.map(({ id }) => [id, staticAsset(`media/meals/${id}.webp`)]));

const similar = new Map<string, string | null>();
/** Foto de un platillo del plan; los que inventa VITACOACH usan la de la receta más parecida. */
export function mealImageFor(option: Pick<MealPlanOption, 'id' | 'name' | 'ingredients' | 'mealType' | 'imageUrl'>): string | null {
  if (mealImageUrls[option.id]) return mealImageUrls[option.id];
  const key = `${option.id}|${option.name}`;
  if (!similar.has(key)) similar.set(key, closestRecipeId(option));
  const id = similar.get(key);
  return (id && mealImageUrls[id]) || option.imageUrl;
}

export const exerciseGuideUrls: Record<string, string> = Object.fromEntries(
  [
    'backpack-romanian-deadlift',
    'single-leg-calf-raise',
    'chair-triceps-dip',
    'standing-calf-raise',
    'leg-press',
    'one-arm-row',
    'kneeling-cable-crunch',
    'split-squat',
    'plank',
    'romanian-deadlift',
    'triceps-pressdown',
    'backpack-curl',
    'dead-bug',
    'row',
    'lateral-raise',
    'pike-push-up',
    'goblet-squat',
    'lat-pulldown',
    'glute-bridge',
    'home-reverse-lunge',
    'barbell-curl',
    'reverse-lunge',
    'shoulder-press',
    'chest-press',
    'incline-barbell-press',
    'push-up',
    'squat',
    'moderate-cardio',
  ].map((slug) => [slug, staticAsset(`media/exercises/${slug}.webp`)]),
);
