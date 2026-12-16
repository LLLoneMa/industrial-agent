import type { Recipe } from './process';
import { recipeProcess } from './processEngineering';
import { defaultRecipeTensions } from './preparation';

export function newPreparationRecipe(unitIds: string[], id: string): Recipe {
  const recipe: Recipe = {
    id,
    name: '新配方',
    material: 'PET',
    version: 0,
    units: unitIds.slice(0, 2),
    thickness: 12,
    width: 1000,
    circumference: 500,
    speed: 120,
    tensions: defaultRecipeTensions(),
    preparation: { protectedFields: [], pendingMaterial: [] },
  };
  recipe.process = recipeProcess(recipe);
  return recipe;
}

// The bundled samples remain available, but are not a user's first configuration.
export function needsFirstRecipe(recipes: Recipe[], applied?: Recipe) {
  return (
    (!applied ||
      (applied.id === 'recipe-standard' && applied.version === 1 && !applied.confirmed)) &&
    recipes.every(
      (r) => ['recipe-standard', 'recipe-paper'].includes(r.id) && r.version === 1 && !r.confirmed
    )
  );
}

export function preferredRecipe(recipes: Recipe[], applied?: Recipe) {
  return recipes.find((r) => r.id === applied?.id) ?? recipes[0];
}
