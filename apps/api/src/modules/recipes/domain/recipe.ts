import type { Language, Recipe as RecipeContent } from '@clinic/domain';

/** A stored recipe. Ingredients point at food_items; amounts in grams. */
export type StoredRecipe = {
  id: string;
  key: string;
  version: number;
  status: 'draft' | 'approved';
  source: string;
  approvedBy: string | null;
  category: RecipeContent['category'];
  servings: number;
  waterMl: number | null;
  cookedWeightG: number | null;
  preparation: string;
  note: string | null;
  names: Record<Language, string>;
  ingredients: Array<{ position: number; foodId: string; grams: number }>;
  createdAt: Date;
};

export const RECIPE_REPOSITORY = Symbol('RECIPE_REPOSITORY');

export interface RecipeRepository {
  /** Insert unless the same key + version exists; returns whether it was inserted. */
  insertIfMissing(recipe: StoredRecipe): Promise<boolean>;
  findById(id: string): Promise<StoredRecipe | null>;
  /** Latest version of each recipe key. */
  listLatest(): Promise<StoredRecipe[]>;
}
