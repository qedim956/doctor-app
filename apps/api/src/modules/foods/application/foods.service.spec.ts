import { readFileSync } from 'node:fs';
import { DomainError, NotFoundError } from '../../../common/errors.js';
import { InMemoryFoodRepository } from '../infrastructure/food.repositories.js';
import { FoodsService } from './foods.service.js';

const NOW = new Date('2026-12-03T10:00:00.000Z');
const file: unknown = JSON.parse(readFileSync(new URL('../../../../content/foods/foods.v1.json', import.meta.url), 'utf8'));

describe('FoodsService (CLAUDE.md §9)', () => {
  it('imports the USDA SR Legacy file; every food starts pending; re-import adds nothing', async () => {
    const repo = new InMemoryFoodRepository();
    const service = new FoodsService(repo);
    const first = await service.import(file, NOW);
    expect(first.inserted).toBe(first.total);
    expect(first.total).toBeGreaterThan(80);
    expect(repo.rows.every((f) => f.verificationStatus === 'pending')).toBe(true);
    expect(await service.import(file, NOW)).toMatchObject({ inserted: 0, skipped: first.total });
  });

  it('keeps the published values and the source id; an unreported nutrient is absent, never 0', async () => {
    const service = new FoodsService(new InMemoryFoodRepository());
    await service.import(file, NOW);
    const [potato] = await service.search({ text: 'kartof' });
    expect(potato).toMatchObject({
      key: 'potato_raw',
      sourceFoodId: 170026,
      sourceVersion: 'SR Legacy 2018-04',
      per100g: { potassium_mg: 425, phosphorus_mg: 57, sodium_mg: 6 },
    });
    expect(potato?.per100g).not.toHaveProperty('oxalate_mg');
    const [lamb] = await service.search({ text: 'qoyun əti, bud' });
    expect(lamb?.per100g).not.toHaveProperty('sugar_g'); // not reported by USDA for this food
  });

  it('searches names in AZ, RU and EN, and by category', async () => {
    const service = new FoodsService(new InMemoryFoodRepository());
    await service.import(file, NOW);
    expect((await service.search({ text: 'Помидор' })).map((f) => f.key)).toEqual(['tomato_raw']);
    expect((await service.search({ text: 'eggplant' })).map((f) => f.key)).toEqual(['eggplant_raw']);
    const herbs = await service.search({ category: 'herbs' });
    expect(herbs.map((f) => f.key).sort()).toEqual(['basil_fresh', 'coriander_fresh', 'dill_fresh', 'mint_fresh', 'parsley_fresh', 'thyme_fresh']);
  });

  it('rejects an invalid file and an unknown id', async () => {
    const service = new FoodsService(new InMemoryFoodRepository());
    await expect(service.import({ source: 'x', sourceVersion: '1', foods: [{ key: 'X' }] }, NOW)).rejects.toThrow(DomainError);
    await expect(service.get('00000000-0000-4000-8000-000000000000')).rejects.toThrow(NotFoundError);
  });

  it('a clinician verifies foods (all or by key); the name is required', async () => {
    const repo = new InMemoryFoodRepository();
    const service = new FoodsService(repo);
    await service.import(file, NOW);
    expect(await service.verify(['tomato_raw'], 'Dr. Test', NOW)).toBe(1);
    expect(repo.rows.find((f) => f.key === 'tomato_raw')).toMatchObject({ verificationStatus: 'verified', verifiedBy: 'Dr. Test' });
    expect(repo.rows.find((f) => f.key === 'potato_raw')?.verificationStatus).toBe('pending');
    expect(await service.verify([], 'Dr. Test', NOW)).toBe(repo.rows.length);
    await expect(service.verify([], ' ', NOW)).rejects.toThrow(DomainError);
  });
});
