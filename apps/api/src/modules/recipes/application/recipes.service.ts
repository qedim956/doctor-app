import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { computeRecipeNutrition, recipeFileSchema, msg } from '@clinic/domain';
import { DomainError, NotFoundError } from '../../../common/errors.js';
import { FoodsService } from '../../foods/application/foods.service.js';
import { RECIPE_REPOSITORY, type RecipeRepository, type StoredRecipe } from '../domain/recipe.js';

/** Recipes with nutrition always recomputed from the food database (CLAUDE.md §9). */
@Injectable()
export class RecipesService {
  constructor(
    @Inject(RECIPE_REPOSITORY) private readonly repo: RecipeRepository,
    private readonly foods: FoodsService,
  ) {}

  /** CLI: import a recipe file; every ingredient must exist in the food database. */
  async import(raw: unknown, now: Date) {
    const parsed = recipeFileSchema.safeParse(raw);
    if (!parsed.success) {
      throw new DomainError(`Resept faylı düzgün deyil: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    }
    const file = parsed.data;
    const foods = await this.foods.findByKeys(file.recipes.flatMap((r) => r.ingredients.map((i) => i.food)));
    const idByKey = new Map(foods.map((f) => [f.key, f.id]));
    const missing = [...new Set(file.recipes.flatMap((r) => r.ingredients.map((i) => i.food)).filter((k) => !idByKey.has(k)))];
    if (missing.length > 0) throw new DomainError(`Qida bazasında olmayan tərkib: ${missing.join(', ')}. Əvvəlcə import-foods işlədin.`);

    let inserted = 0;
    for (const r of file.recipes) {
      const recipe: StoredRecipe = {
        id: randomUUID(),
        key: r.key,
        version: file.version,
        status: file.status,
        source: file.source,
        approvedBy: file.approvedBy ?? null,
        category: r.category,
        servings: r.servings,
        waterMl: r.waterMl ?? null,
        cookedWeightG: r.cookedWeightG ?? null,
        preparation: r.preparation,
        note: r.todo ?? null,
        names: r.name,
        ingredients: r.ingredients.map((i, position) => ({ position, foodId: idByKey.get(i.food) ?? '', grams: i.grams })),
        createdAt: now,
      };
      if (await this.repo.insertIfMissing(recipe)) inserted++;
    }
    return { total: file.recipes.length, inserted, skipped: file.recipes.length - inserted };
  }

  /** Latest version of every recipe, with nutrition per serving. */
  async list() {
    const recipes = await this.repo.listLatest();
    return this.withNutrition(recipes);
  }

  async get(id: string) {
    const recipe = await this.repo.findById(id);
    if (!recipe) throw new NotFoundError(msg('recipe_not_found'));
    const [view] = await this.withNutrition([recipe]);
    return view;
  }

  private async withNutrition(recipes: StoredRecipe[]) {
    const foods = await this.foods.findByIds(recipes.flatMap((r) => r.ingredients.map((i) => i.foodId)));
    const byId = new Map(foods.map((f) => [f.id, f]));
    const per100g = Object.fromEntries(foods.map((f) => [f.id, f.per100g]));
    return recipes.map((r) => {
      const nutrition = computeRecipeNutrition(
        {
          key: r.key,
          name: r.names,
          category: r.category,
          servings: r.servings,
          ingredients: r.ingredients.map((i) => ({ food: i.foodId, grams: i.grams })),
          cookedWeightG: r.cookedWeightG ?? undefined,
          preparation: r.preparation,
        },
        per100g,
      );
      return {
        ...r,
        ingredients: r.ingredients.map((i) => {
          const f = byId.get(i.foodId);
          return { ...i, foodKey: f?.key ?? null, names: f?.names ?? null, verificationStatus: f?.verificationStatus ?? null };
        }),
        nutrition,
        /** Disclosed to the reader (CLAUDE.md §9): not applied / not included. */
        disclosure: { saltIncluded: false, cookingLossApplied: false },
      };
    });
  }
}
