import { z } from 'zod';
import { FOOD_NUTRIENT_KEYS, type FoodNutrient, nutrientRecord, type NutrientValues } from './foods.js';

// Recipes (CLAUDE.md §9): nutrients are calculated from the ingredient records, never typed
// in. Unknown stays unknown; cooking losses are not applied and this is disclosed.

const key = z.string().regex(/^[a-z][a-z0-9_]*$/);

export const RECIPE_CATEGORIES = ['main', 'soup', 'salad', 'pastry', 'dessert', 'side', 'breakfast'] as const;

export const recipeSchema = z.strictObject({
  key,
  name: z.strictObject({ az: z.string().min(1), ru: z.string().min(1), en: z.string().min(1) }),
  category: z.enum(RECIPE_CATEGORIES),
  servings: z.number().int().positive(),
  ingredients: z
    .array(z.strictObject({ food: key, grams: z.number().positive(), note: z.string().optional() }))
    .min(1),
  /** Water added while cooking (no nutrients counted). */
  waterMl: z.number().nonnegative().optional(),
  /** Weight of the finished dish, when measured; lets the app show values per 100 g cooked. */
  cookedWeightG: z.number().positive().optional(),
  preparation: z.string().min(1),
  todo: z.string().optional(),
});
export type Recipe = z.infer<typeof recipeSchema>;

export const recipeFileSchema = z.object({
  version: z.number().int().positive(),
  status: z.enum(['draft', 'approved']),
  approvedBy: z.string().optional(),
  approvedAt: z.iso.date().optional(),
  source: z.string().min(1),
  recipes: z.array(recipeSchema).min(1),
});

export type RecipeNutrition = {
  /** Whole dish, from raw ingredients. null = at least one ingredient's value is unknown. */
  total: NutrientValues;
  perServing: NutrientValues;
  /** Per 100 g of the cooked dish, only when its cooked weight is known. */
  per100gCooked: NutrientValues | null;
  rawWeightG: number;
  /** Ingredient keys not found in the food database (the whole result is then unusable). */
  missingFoods: string[];
  /** Nutrients that are null because an ingredient does not report them. */
  unknownNutrients: FoodNutrient[];
  /** Always false for now: disclosed to the user (CLAUDE.md §9). */
  cookingLossApplied: false;
};

const round = (n: number) => Math.round(n * 10) / 10;

/** Sum the ingredients' nutrients (per 100 g values × grams / 100). */
export function computeRecipeNutrition(
  recipe: Recipe,
  per100gByFood: Record<string, Partial<Record<FoodNutrient, number | null>> | undefined>,
): RecipeNutrition {
  const missingFoods = recipe.ingredients.map((i) => i.food).filter((f) => !per100gByFood[f]);
  const total = nutrientRecord((k) => {
    if (missingFoods.length > 0) return null;
    let sum = 0;
    for (const i of recipe.ingredients) {
      const v = per100gByFood[i.food]?.[k];
      if (v === null || v === undefined) return null; // one unknown ingredient → unknown total
      sum += (v * i.grams) / 100;
    }
    return round(sum);
  });
  const divide = (by: number) =>
    nutrientRecord((k) => {
      const v = total[k];
      return v === null ? null : round(v / by);
    });
  return {
    total,
    perServing: divide(recipe.servings),
    per100gCooked: recipe.cookedWeightG ? divide(recipe.cookedWeightG / 100) : null,
    rawWeightG: round(recipe.ingredients.reduce((s, i) => s + i.grams, 0)),
    missingFoods,
    unknownNutrients: FOOD_NUTRIENT_KEYS.filter((k) => total[k] === null),
    cookingLossApplied: false,
  };
}
