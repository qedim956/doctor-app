import { readFileSync } from 'node:fs';
import { computeRecipeNutrition, foodImportFileSchema, recipeFileSchema } from '@clinic/domain';

// The draft recipes must stay consistent with the food database they are built from.

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const recipes = recipeFileSchema.parse(read('./recipes.v2.json'));
const foods = foodImportFileSchema.parse(read('../foods/foods.v1.json'));
const per100g = Object.fromEntries(foods.foods.map((f) => [f.key, f.per100g]));

describe('recipes v2 (approved)', () => {
  it('is approved by the clinical owner (2026-12-03)', () => {
    expect(recipes).toMatchObject({ status: 'approved', approvedBy: 'Dr. Leyla Elmarlı Babayeva', approvedAt: '2026-12-03' });
    expect(new Set(recipes.recipes.map((r) => r.key)).size).toBe(recipes.recipes.length);
  });

  it.each(recipes.recipes.map((r) => [r.key, r] as const))('%s: every ingredient is in the food database', (_k, r) => {
    expect(computeRecipeNutrition(r, per100g).missingFoods).toEqual([]);
  });

  it('plov per serving is computed from USDA values; sugar is unknown because lamb has no sugar value', () => {
    const plov = recipes.recipes.find((r) => r.key === 'plov_lamb');
    if (!plov) throw new Error('plov missing');
    const n = computeRecipeNutrition(plov, per100g);
    // Whole dish = Σ grams × USDA value / 100, then ÷ 6 servings (no clinical bound asserted here).
    const expectedK = plov.ingredients.reduce((sum, i) => sum + (i.grams * (per100g[i.food]?.potassium_mg ?? 0)) / 100, 0);
    expect(n.total.potassium_mg).toBeCloseTo(expectedK, 0);
    expect(n.perServing.potassium_mg).toBeCloseTo(expectedK / plov.servings, 0);
    expect(n.perServing.sugar_g).toBeNull();
  });
});
