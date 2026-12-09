import { describe, expect, it } from 'vitest';
import { computeRecipeNutrition, type Recipe } from './recipes.js';

const recipe: Recipe = {
  key: 'test_dish',
  name: { az: 'T', ru: 'T', en: 'T' },
  category: 'main',
  servings: 2,
  ingredients: [
    { food: 'a', grams: 200 },
    { food: 'b', grams: 50 },
  ],
  preparation: 'x',
};
// Test values only.
const foods = {
  a: { potassium_mg: 400, protein_g: 10, sugar_g: 1 },
  b: { potassium_mg: 100, protein_g: 20, sugar_g: null },
};

describe('computeRecipeNutrition (CLAUDE.md §9)', () => {
  it('sums ingredients (per 100 g × grams) and divides by servings', () => {
    const r = computeRecipeNutrition(recipe, foods);
    expect(r.total.potassium_mg).toBe(850); // 400×2 + 100×0.5
    expect(r.perServing.potassium_mg).toBe(425);
    expect(r.total.protein_g).toBe(30);
    expect(r.rawWeightG).toBe(250);
    expect(r.cookingLossApplied).toBe(false);
  });

  it('one unknown ingredient value makes the dish value unknown (never 0)', () => {
    const r = computeRecipeNutrition(recipe, foods);
    expect(r.total.sugar_g).toBeNull();
    expect(r.unknownNutrients).toContain('sugar_g');
    expect(r.unknownNutrients).toContain('oxalate_mg');
  });

  it('per 100 g of the cooked dish only with a measured cooked weight', () => {
    expect(computeRecipeNutrition(recipe, foods).per100gCooked).toBeNull();
    const cooked = computeRecipeNutrition({ ...recipe, cookedWeightG: 425 }, foods);
    expect(cooked.per100gCooked?.potassium_mg).toBe(200);
  });

  it('a missing food makes everything unknown and is reported', () => {
    const r = computeRecipeNutrition(recipe, { a: foods.a });
    expect(r.missingFoods).toEqual(['b']);
    expect(r.total.potassium_mg).toBeNull();
  });
});
