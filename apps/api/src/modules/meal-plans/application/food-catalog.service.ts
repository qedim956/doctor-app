import { Inject, Injectable } from '@nestjs/common';
import { type CatalogEntry, isAnimalCategory, type MealValidationRuleset, PLAN_NUTRIENTS, type PlanValues } from '@clinic/domain';
import { FoodsService } from '../../foods/application/foods.service.js';
import { RecipesService } from '../../recipes/application/recipes.service.js';

export const MEAL_VALIDATION_RULESET = Symbol('MEAL_VALIDATION_RULESET');

const round1 = (n: number) => Math.round(n * 10) / 10;
export const emptyPlanValues = (): PlanValues => ({
  energy_kcal: null, protein_g: null, carbohydrate_g: null, fat_g: null, sodium_mg: null, potassium_mg: null, phosphorus_mg: null, calcium_mg: null, animal_protein_g: null,
});

/**
 * What a plan or a diary entry may reference: approved recipes (per serving) and verified
 * foods (per 100 g), every value recalculated from the food database (CLAUDE.md §9).
 */
@Injectable()
export class FoodCatalogService {
  constructor(
    @Inject(MEAL_VALIDATION_RULESET) private readonly ruleset: MealValidationRuleset,
    private readonly recipes: RecipesService,
    private readonly foods: FoodsService,
  ) {}

  /** Approved recipes and verified foods, values recalculated from the database. */
  async build(): Promise<Map<string, CatalogEntry>> {
    const [recipes, foods] = await Promise.all([this.recipes.list(), this.foods.listVerified()]);
    const foodByKey = new Map(foods.map((f) => [f.key, f]));
    const map = new Map<string, CatalogEntry>();
    for (const f of foods) {
      const values = emptyPlanValues();
      for (const k of PLAN_NUTRIENTS) values[k] = f.per100g[k] ?? null;
      const protein = f.per100g.protein_g;
      values.animal_protein_g = isAnimalCategory(this.ruleset, f.category) ? (protein ?? null) : 0;
      map.set(`food:${f.key}`, { ref: `food:${f.key}`, kind: 'food', usable: true, names: f.names, category: f.category, values, waterPer100g: f.per100g.water_g ?? null, foodKeys: [f.key], buy: [{ key: f.key, names: f.names, grams: 1 }] });
    }
    for (const r of recipes) {
      const values = emptyPlanValues();
      for (const k of PLAN_NUTRIENTS) values[k] = r.nutrition.perServing[k];
      let animal: number | null = 0;
      for (const i of r.ingredients) {
        const f = i.foodKey ? foodByKey.get(i.foodKey) : undefined;
        if (!f) {
          animal = null; // ingredient not verified → unknown, and the recipe is unusable
          break;
        }
        if (!isAnimalCategory(this.ruleset, f.category)) continue;
        const p = f.per100g.protein_g;
        if (p === undefined || animal === null) {
          animal = null;
          break;
        }
        animal += (p * i.grams) / 100;
      }
      values.animal_protein_g = animal === null ? null : round1(animal / r.servings);
      const usable = r.status === 'approved' && r.ingredients.every((i) => i.verificationStatus === 'verified');
      const foodKeys = r.ingredients.flatMap((i) => (i.foodKey ? [i.foodKey] : []));
      const buy = r.ingredients.every((i) => i.foodKey && foodByKey.has(i.foodKey))
        ? r.ingredients.map((i) => ({ key: i.foodKey!, names: foodByKey.get(i.foodKey!)!.names, grams: i.grams / r.servings }))
        : undefined;
      map.set(`recipe:${r.key}`, { ref: `recipe:${r.key}`, kind: 'recipe', usable, names: r.names, category: r.category, values, foodKeys, buy });
    }
    return map;
  }

}
