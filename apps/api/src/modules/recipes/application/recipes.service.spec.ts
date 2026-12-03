import { readFileSync } from 'node:fs';
import { DomainError } from '../../../common/errors.js';
import { FoodsService } from '../../foods/application/foods.service.js';
import { InMemoryFoodRepository } from '../../foods/infrastructure/food.repositories.js';
import { InMemoryRecipeRepository } from '../infrastructure/recipe.repositories.js';
import { RecipesService } from './recipes.service.js';

const NOW = new Date('2026-12-03T10:00:00.000Z');
const read = (p: string): unknown => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const foodsFile = read('../../../../content/foods/foods.v1.json');
const recipesFile = read('../../../../content/recipes/recipes.v2.json');

async function setup(withFoods = true) {
  const foods = new FoodsService(new InMemoryFoodRepository());
  if (withFoods) await foods.import(foodsFile, NOW);
  return new RecipesService(new InMemoryRecipeRepository(), foods);
}

describe('RecipesService (CLAUDE.md §9)', () => {
  it('imports the recipes once; re-import adds nothing', async () => {
    const service = await setup();
    const first = await service.import(recipesFile, NOW);
    expect(first).toMatchObject({ total: 14, inserted: 14 });
    expect(await service.import(recipesFile, NOW)).toMatchObject({ inserted: 0, skipped: 14 });
  });

  it('refuses recipes whose foods are not in the database', async () => {
    const service = await setup(false);
    await expect(service.import(recipesFile, NOW)).rejects.toThrow(DomainError);
  });

  it('lists recipes with nutrition per serving recomputed from the food database, and the disclosures', async () => {
    const service = await setup();
    await service.import(recipesFile, NOW);
    const list = await service.list();
    const plov = list.find((r) => r.key === 'plov_lamb');
    expect(plov).toMatchObject({ status: 'approved', approvedBy: 'Dr. Leyla Elmarlı Babayeva', servings: 6, disclosure: { saltIncluded: false, cookingLossApplied: false } });
    expect(plov?.nutrition.missingFoods).toEqual([]);
    expect(plov?.nutrition.perServing.potassium_mg).toBeCloseTo(806.9, 1);
    expect(plov?.ingredients[0]).toMatchObject({ foodKey: 'rice_white_raw', grams: 500, verificationStatus: 'pending' });
    expect(plov?.ingredients[0]?.names?.az).toBe('Düyü, ağ, uzun dənəli (çiy)');
  });
});
