import { InMemoryClinicalPlanRepository } from '../../nutrition/infrastructure/clinical-plan.repositories.js';
import { StonesService } from '../../stones/application/stones.service.js';
import { InMemoryStoneRepository } from '../../stones/infrastructure/stones.repositories.js';
import { readFileSync } from 'node:fs';
import { createFoodLogSchema, type CreateFoodLogInput } from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { InMemoryDialysisRepository } from '../../dialysis/infrastructure/dialysis.repositories.js';
import { FoodsService } from '../../foods/application/foods.service.js';
import { InMemoryFoodRepository } from '../../foods/infrastructure/food.repositories.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { InMemoryLabResultRepository } from '../../labs/infrastructure/in-memory-lab-result.repository.js';
import { FoodCatalogService } from '../../meal-plans/application/food-catalog.service.js';
import { loadMealValidationRuleset } from '../../meal-plans/infrastructure/meal-plan-content.loader.js';
import { NutrientTargetsService } from '../../nutrition/application/nutrient-targets.service.js';
import { InMemoryNutrientPrescriptionRepository } from '../../nutrition/infrastructure/nutrient-prescription.repositories.js';
import { loadNutritionGuidelines } from '../../../common/clinical-rules/guidelines.loader.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import {
  InMemoryQuestionnaireAnswerRepository,
  InMemoryQuestionnaireVersionRepository,
} from '../../questionnaires/infrastructure/in-memory-questionnaire.repositories.js';
import { RecipesService } from '../../recipes/application/recipes.service.js';
import { InMemoryRecipeRepository } from '../../recipes/infrastructure/recipe.repositories.js';
import { InMemoryFoodLogRepository } from '../infrastructure/food-log.repositories.js';
import { FoodLogsService } from './food-logs.service.js';

// 2026-12-03 23:30 in Baku (UTC+4) is still 2026-12-03 locally, 19:30 UTC.
const NOW = new Date('2026-12-03T19:30:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const read = (p: string): unknown => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

async function setup({ verify = true } = {}) {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Test', birthDate: new Date('1960-03-10'), sex: 'male' });
  const labs = new LabsService(new InMemoryLabResultRepository(), patients);
  const questionnaires = new QuestionnairesService(new InMemoryQuestionnaireVersionRepository(), new InMemoryQuestionnaireAnswerRepository(), { allowDraft: true }, patients, labs);
  await questionnaires.publish(read('../../../../content/questionnaires/intake.v10.json'), NOW);
  const { version } = await questionnaires.state(patient.id, 'intake', NOW);
  await questionnaires.save(
    patient.id,
    'intake',
    { versionId: version.id, answers: { 'core.has_diabetes': { value: false }, 'dx.conditions': { value: ['ckd'] }, 'ckd.stage': { value: 'g3a' }, 'core.height': { value: 170 }, 'core.weight': { value: 70 }, 'core.activity': { value: 'moderate' } } },
    USER,
    NOW,
  );
  const foods = new FoodsService(new InMemoryFoodRepository());
  await foods.import(read('../../../../content/foods/foods.v1.json'), NOW);
  if (verify) await foods.verify([], 'Dr. Test', NOW);
  const recipes = new RecipesService(new InMemoryRecipeRepository(), foods);
  await recipes.import(read('../../../../content/recipes/recipes.v2.json'), NOW);
  const catalog = new FoodCatalogService(loadMealValidationRuleset(), recipes, foods);
  const targets = new NutrientTargetsService(loadNutritionGuidelines(), { allowDraft: false }, new InMemoryNutrientPrescriptionRepository(), questionnaires, new DialysisService(new InMemoryDialysisRepository(), patients), labs, patients, new StonesService(new InMemoryStoneRepository(), loadNutritionGuidelines(), patients), new InMemoryClinicalPlanRepository());
  const service = new FoodLogsService(new InMemoryFoodLogRepository(), catalog, targets, patients);
  const add = (input: CreateFoodLogInput, now = NOW) => service.add(patient.id, createFoodLogSchema.parse(input), USER, now);
  return { service, add, patientId: patient.id };
}

describe('FoodLogsService (CLAUDE.md §12)', () => {
  it('logs a food in grams with values from the database, and a recipe in servings', async () => {
    const { add } = await setup();
    const potato = await add({ ref: 'food:potato_raw', amount: 200, unit: 'g', mealType: 'lunch' });
    expect(potato.values).toMatchObject({ potassium_mg: 850, phosphorus_mg: 114, sodium_mg: 12 }); // 425 / 57 / 6 per 100 g × 2
    const plov = await add({ ref: 'recipe:plov_lamb', amount: 1, unit: 'serving', mealType: 'dinner' });
    expect(plov.values.potassium_mg).toBeCloseTo(806.9, 1);
  });

  it('refuses unverified foods, unknown references and a wrong unit', async () => {
    const { add } = await setup({ verify: false });
    await expect(add({ ref: 'food:potato_raw', amount: 100, unit: 'g', mealType: 'lunch' })).rejects.toMatchObject({ code: 'food_not_available' });
    expect(createFoodLogSchema.safeParse({ ref: 'recipe:plov_lamb', amount: 200, unit: 'g', mealType: 'lunch' }).success).toBe(false);
  });

  it("day totals use the patient's local day (Asia/Baku); undo stops an entry counting", async () => {
    const { service, add, patientId } = await setup();
    const a = await add({ ref: 'food:potato_raw', amount: 100, unit: 'g', mealType: 'lunch' });
    await add({ ref: 'food:potato_raw', amount: 100, unit: 'g', mealType: 'dinner', eatenAt: '2026-12-03T20:30:00.000Z' }, new Date('2026-12-03T21:00:00.000Z')); // 00:30 next day in Baku
    let day = await service.day(patientId, undefined, NOW);
    expect(day).toMatchObject({ date: '2026-12-03', totals: { potassium_mg: 425 } });
    await service.void(patientId, a.id, USER, NOW);
    day = await service.day(patientId, '2026-12-03', NOW);
    expect(day.entries).toHaveLength(0);
    expect((await service.day(patientId, '2026-12-04', NOW)).totals.potassium_mg).toBe(425);
    await expect(service.void(patientId, '00000000-0000-4000-8000-000000000000', USER, NOW)).rejects.toThrow(NotFoundError);
  });

  it('K14 (owner 2026-12-20): water of logged foods per day; recipe water is unknown, never 0', async () => {
    const { service, add, patientId } = await setup();
    const potato = await add({ ref: 'food:potato_raw', amount: 200, unit: 'g', mealType: 'lunch' });
    expect(potato.waterMl).toBe(158.5); // 79.25 g / 100 g × 2
    const plov = await add({ ref: 'recipe:plov_lamb', amount: 1, unit: 'serving', mealType: 'dinner' });
    expect(plov.waterMl).toBeNull();
    await add({ ref: 'food:cucumber_raw', amount: 100, unit: 'g', mealType: 'dinner' });
    expect(await service.waterOfDays(patientId, ['2026-12-03', '2026-12-02'])).toEqual([
      { date: '2026-12-03', ml: 254, unknownEntries: 1 },
      { date: '2026-12-02', ml: 0, unknownEntries: 0 },
    ]);
  });

  it('progress against the targets: protein range and the sodium maximum (2300 mg)', async () => {
    const { service, add, patientId } = await setup();
    await add({ ref: 'recipe:plov_lamb', amount: 1, unit: 'serving', mealType: 'lunch' });
    const day = await service.day(patientId, undefined, NOW);
    const protein = day.progress.find((p) => p.nutrient === 'protein');
    expect(protein).toMatchObject({ min: 56, max: 56 }); // 0.8 g/kg (KDIGO 2024, owner decision 2026-12-13)
    expect(day.progress.find((p) => p.nutrient === 'sodium')).toMatchObject({ max: 2300, state: 'ok' });
  });

  it('a future time is refused; search finds AZ / RU names; recent lists distinct items', async () => {
    const { service, add, patientId } = await setup();
    await expect(add({ ref: 'food:potato_raw', amount: 100, unit: 'g', mealType: 'lunch', eatenAt: '2026-12-04T10:00:00.000Z' })).rejects.toMatchObject({ code: 'eaten_in_future' });
    expect((await service.search('kartof')).map((r) => r.ref)).toContain('food:potato_raw');
    expect((await service.search('плов')).length).toBeGreaterThan(0);
    await add({ ref: 'food:potato_raw', amount: 100, unit: 'g', mealType: 'lunch' });
    await add({ ref: 'food:potato_raw', amount: 100, unit: 'g', mealType: 'dinner' });
    expect(await service.recent(patientId)).toHaveLength(1);
  });
});
