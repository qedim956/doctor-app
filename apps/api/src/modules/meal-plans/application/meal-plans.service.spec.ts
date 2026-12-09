import { readFileSync } from 'node:fs';
import type { AiMealPlan } from '@clinic/domain';
import { DomainError, NotFoundError } from '../../../common/errors.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { InMemoryDialysisRepository } from '../../dialysis/infrastructure/dialysis.repositories.js';
import { FoodsService } from '../../foods/application/foods.service.js';
import { InMemoryFoodRepository } from '../../foods/infrastructure/food.repositories.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { InMemoryLabResultRepository } from '../../labs/infrastructure/in-memory-lab-result.repository.js';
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
import { AiProviderError, type MealPlanProvider, type ProviderResult } from '../domain/meal-plan.js';
import { loadMealPlanPrompt, loadMealValidationRuleset } from '../infrastructure/meal-plan-content.loader.js';
import { InMemoryMealPlanRepository } from '../infrastructure/meal-plan.repositories.js';
import { FoodCatalogService } from './food-catalog.service.js';
import { MealPlansService } from './meal-plans.service.js';

const NOW = new Date('2026-12-03T10:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const DOCTOR = '22222222-2222-4222-8222-222222222222';
const read = (p: string): unknown => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

/** A plan of real catalog references (amounts chosen for the test, not clinical advice). */
const PLAN: AiMealPlan = {
  language: 'az',
  days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
    day,
    meals: [
      { meal_type: 'breakfast', items: [{ ref: 'food:tomato_raw', amount: 150, unit: 'g' }], preparation_note: '' },
      { meal_type: 'lunch', items: [{ ref: 'recipe:plov_lamb', amount: 1, unit: 'serving' }], preparation_note: '' },
      { meal_type: 'dinner', items: [{ ref: 'food:potato_raw', amount: 200, unit: 'g' }], preparation_note: 'Bişirib verin.' },
    ],
  })),
};

class FakeProvider implements MealPlanProvider {
  readonly calls: Array<{ system: string; user: string }> = [];
  constructor(private readonly answers: Array<unknown | Error>) {}
  async propose(input: { system: string; user: string }): Promise<ProviderResult> {
    this.calls.push(input);
    const a = this.answers[Math.min(this.calls.length - 1, this.answers.length - 1)];
    if (a instanceof Error) throw a;
    return { raw: a, model: 'fake-model', inputTokens: 100, outputTokens: 50 };
  }
}

async function setup(answers: Array<unknown | Error>, opts: { dx?: string[]; diabetes?: boolean; allergies?: string } = {}) {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Test Pasiyent', birthDate: new Date('1960-03-10'), sex: 'male' });
  const labs = new LabsService(new InMemoryLabResultRepository(), patients);
  const questionnaires = new QuestionnairesService(
    new InMemoryQuestionnaireVersionRepository(),
    new InMemoryQuestionnaireAnswerRepository(),
    { allowDraft: true },
    patients,
    labs,
  );
  await questionnaires.publish(read('../../../../content/questionnaires/intake.v5.json'), NOW);
  const { version } = await questionnaires.state(patient.id, 'intake', NOW);
  if (opts.dx) {
    await questionnaires.save(
      patient.id,
      'intake',
      {
        versionId: version.id,
        answers: {
          'core.has_diabetes': { value: opts.diabetes ?? false },
          'dx.conditions': { value: opts.dx },
          ...(opts.dx.includes('ckd') ? { 'ckd.stage': { value: 'g3a' } } : {}),
          'core.height': { value: 170 },
          'core.weight': { value: 70 },
          'core.activity': { value: 'moderate' },
          ...(opts.allergies ? { 'core.allergies': { value: opts.allergies } } : {}),
        },
      },
      USER,
      NOW,
    );
  }
  const foods = new FoodsService(new InMemoryFoodRepository());
  await foods.import(read('../../../../content/foods/foods.v1.json'), NOW);
  await foods.verify([], 'Dr. Test', NOW);
  const recipes = new RecipesService(new InMemoryRecipeRepository(), foods);
  await recipes.import(read('../../../../content/recipes/recipes.v2.json'), NOW);
  const targets = new NutrientTargetsService(
    loadNutritionGuidelines(),
    { allowDraft: false },
    new InMemoryNutrientPrescriptionRepository(),
    questionnaires,
    new DialysisService(new InMemoryDialysisRepository(), patients),
    labs,
    patients,
  );
  const provider = new FakeProvider(answers);
  const repo = new InMemoryMealPlanRepository();
  const service = new MealPlansService(repo, provider, loadMealValidationRuleset(), loadMealPlanPrompt(), targets, new FoodCatalogService(loadMealValidationRuleset(), recipes, foods), questionnaires, patients);
  const generate = async () => {
    const started = await service.generate(patient.id, USER, NOW);
    await service.settled(started.id);
    return { started, plan: await service.getForDoctor(patient.id, started.id, NOW) };
  };
  return { service, provider, repo, generate, patientId: patient.id };
}

describe('MealPlansService (CLAUDE.md §10, §11)', () => {
  it('no targets yet (questionnaire not answered) → no LLM call', async () => {
    const { service, provider, patientId } = await setup([PLAN]);
    await expect(service.generate(patientId, USER, NOW)).rejects.toMatchObject({ code: 'targets_incomplete_data' });
    expect(provider.calls).toHaveLength(0);
  });

  it('generates, recalculates from the database and waits for the doctor; the LLM sees no identity', async () => {
    const { started, plan } = await (await setup([PLAN], { dx: ['ckd'] })).generate();
    expect(started.status).toBe('generating');
    // a plan that misses the targets is regenerated once (bounded), then kept for the doctor
    expect(plan.attempts).toBe(plan.outcome === 'failed' ? 2 : 1);
    expect(plan).toMatchObject({ status: 'awaiting_review', versions: { prompt: 'meal-plan.v2', schema: 1, validationRuleset: 1, model: 'fake-model' } });
    expect(plan.days?.[0]?.meals[1]?.items[0]).toMatchObject({ ref: 'recipe:plov_lamb', names: { az: expect.any(String) } });
    expect(plan.totals?.[0]?.totals.energy_kcal).toBeGreaterThan(0);
  });

  it('sends no name and only verified catalog references to the LLM; allergy text marked as patient text', async () => {
    const s = await setup([PLAN], { dx: ['ckd'], allergies: 'qoz' });
    await s.generate();
    const user = s.provider.calls[0]?.user ?? '';
    expect(user).not.toContain('Test Pasiyent');
    expect(user).toContain('"allergies_patient_text":"qoz"');
    expect(user).toContain('recipe:plov_lamb');
    expect(s.provider.calls[0]?.system).toContain('±10 %');
  });

  it('invalid output → one bounded regeneration with the findings; still invalid → generation_failed', async () => {
    const s = await setup([{ nonsense: true }, PLAN], { dx: ['ckd'] });
    const { plan } = await s.generate();
    expect(plan.attempts).toBe(2);
    expect(s.provider.calls[1]?.user).toContain('validator_findings');

    const t = await setup([{ nonsense: true }], { dx: ['ckd'] });
    const r = await t.generate();
    expect(r.plan).toMatchObject({ status: 'generation_failed', errorCode: 'ai_invalid_output', attempts: 2 });
  });

  it('provider error → generation_failed with a stable code; nothing shown to the patient', async () => {
    const s = await setup([new AiProviderError('x', 'ai_not_configured')], { dx: ['ckd'] });
    const { plan } = await s.generate();
    expect(plan).toMatchObject({ status: 'generation_failed', errorCode: 'ai_not_configured' });
    expect(await s.service.current(s.patientId, NOW)).toBeNull();
  });

  it('the patient sees a plan only after the doctor approves it; a failed plan cannot be approved', async () => {
    const s = await setup([PLAN], { dx: ['ckd'] });
    const { started, plan } = await s.generate();
    await expect(s.service.getForPatient(s.patientId, started.id, NOW)).rejects.toThrow(NotFoundError);
    if (plan.outcome === 'failed') {
      await expect(s.service.review(s.patientId, started.id, { decision: 'approved' }, DOCTOR, NOW)).rejects.toMatchObject({ code: 'plan_not_approvable' });
      // force a reviewable outcome to test the approval path
      const stored = s.repo.plans[0];
      if (stored) stored.outcome = 'requires_review';
    }
    const reviewed = await s.service.review(s.patientId, started.id, { decision: 'approved', note: 'OK' }, DOCTOR, NOW);
    expect(reviewed).toMatchObject({ status: 'approved', review: { decision: 'approved', note: 'OK' } });
    const current = await s.service.current(s.patientId, NOW);
    expect(current?.id).toBe(started.id);
    expect(current).not.toHaveProperty('findings');
  });

  it('a plan built from an earlier clinical reference is hidden from the patient and cannot be approved', async () => {
    const s = await setup([PLAN], { dx: ['ckd'] });
    const { started } = await s.generate();
    const stored = s.repo.plans[0];
    if (!stored) throw new Error('no plan');
    stored.outcome = 'requires_review';
    await s.service.review(s.patientId, started.id, { decision: 'approved' }, DOCTOR, NOW);
    // Simulate a plan stored before nutrition-guidelines v1 (no reference key in the snapshot).
    delete stored.targets.rulesetKey;
    expect((await s.service.list(s.patientId, NOW))[0]).toMatchObject({ referenceOutdated: true });
    await expect(s.service.getForPatient(s.patientId, started.id, NOW)).rejects.toThrow(NotFoundError);
    expect(await s.service.current(s.patientId, NOW)).toBeNull();
    await expect(s.service.review(s.patientId, started.id, { decision: 'approved' }, DOCTOR, NOW)).rejects.toMatchObject({ code: 'plan_reference_outdated' });
  });

  it('one job at a time and at most 3 plans per 24 h', async () => {
    const s = await setup([PLAN], { dx: ['ckd'] });
    const first = await s.service.generate(s.patientId, USER, NOW);
    await expect(s.service.generate(s.patientId, USER, NOW)).rejects.toMatchObject({ code: 'plan_generating' });
    await s.service.settled(first.id);
    await s.generate();
    await s.generate();
    await expect(s.service.generate(s.patientId, USER, NOW)).rejects.toBeInstanceOf(DomainError);
  });
});
