import { ConsentsService } from '../../consents/application/consents.service.js';
import { InMemoryConsentRepository, loadConsentDocuments } from '../../consents/infrastructure/consent.repositories.js';
import { InMemoryClinicalPlanRepository } from '../../nutrition/infrastructure/clinical-plan.repositories.js';
import { StonesService } from '../../stones/application/stones.service.js';
import { InMemoryStoneRepository } from '../../stones/infrastructure/stones.repositories.js';
import { readFileSync } from 'node:fs';
import type { AiMenu } from '@clinic/domain';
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
import { loadDishTemplates, loadMealPlanPrompt, loadMealValidationRuleset } from '../infrastructure/meal-plan-content.loader.js';
import { InMemoryMealPlanRepository } from '../infrastructure/meal-plan.repositories.js';
import { FoodCatalogService } from './food-catalog.service.js';
import { MealPlansService } from './meal-plans.service.js';

const NOW = new Date('2026-12-03T10:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const DOCTOR = '22222222-2222-4222-8222-222222222222';
const read = (p: string): unknown => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

/** A menu of real dish templates (portions chosen for the test, not clinical advice); CKD → 1 snack a day. */
const B = ['b.oats_apple', 'b.oats_apple', 'b.oat_pancake', 'b.oat_pancake', 'xd.spinach_kuku', 'xd.spinach_kuku', 'b.eggs_cucumber'];
const L = ['l.chicken_bulgur_soup', 'l.yarpaq_dolma_bulgur', 'l.kalam_dolma', 'l.sturgeon_buckwheat', 'xd.lentil_soup', 'xh.plov_small', 'xh.dusbere'];
const D = ['d.chicken_buckwheat', 'd.eggplant_dolma', 'xd.chicken_beans', 'xh.pasta_chicken', 'd.salmon_veg', 'd.beef_lula', 'd.chicken_guvec'];
const S = ['s.apple', 's.pear', 's.apple', 's.pear', 's.apple', 's.pear', 's.apple'];
const meal = (meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack', dish_id: string) =>
  ({ meal_type, dish_id, portion: 1, use: [], dish_name: 'X', photo: 'stew' as const, steps: [], preparation_note: '' });
const PLAN: AiMenu = {
  language: 'az',
  days: [0, 1, 2, 3, 4, 5, 6].map((i) => ({
    day: i + 1,
    meals: [meal('breakfast', B[i]!), meal('lunch', L[i]!), meal('dinner', D[i]!), meal('snack', S[i]!)],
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

async function setup(answers: Array<unknown | Error>, opts: { dx?: string[]; diabetes?: boolean; allergies?: string; aiConsent?: boolean } = {}) {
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
  await questionnaires.publish(read('../../../../content/questionnaires/intake.v10.json'), NOW);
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
    new StonesService(new InMemoryStoneRepository(), loadNutritionGuidelines(), patients),
    new InMemoryClinicalPlanRepository(),
  );
  const provider = new FakeProvider(answers);
  const repo = new InMemoryMealPlanRepository();
  const consents = new ConsentsService(new InMemoryConsentRepository(), loadConsentDocuments(), patients);
  if (opts.aiConsent !== false) await consents.decide(patient.id, USER, { kind: 'ai_processing', version: 1, granted: true }, 'az', NOW);
  const service = new MealPlansService(repo, provider, loadMealValidationRuleset(), loadMealPlanPrompt(), loadDishTemplates(), targets, new FoodCatalogService(loadMealValidationRuleset(), recipes, foods), questionnaires, patients, consents);
  const generate = async () => {
    const started = await service.generate(patient.id, USER, NOW);
    await service.settled(started.id);
    return { started, plan: await service.getForDoctor(patient.id, started.id, NOW) };
  };
  return { service, provider, repo, generate, targets, patientId: patient.id };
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
    expect(plan).toMatchObject({ status: 'awaiting_review', versions: { prompt: 'meal-plan.v7', schema: 3, validationRuleset: 8, model: 'fake-model' } });
    // the dish is expanded by the backend into its foods (raw grams × portion)
    expect(plan.days?.[0]?.meals[1]?.items[0]).toMatchObject({ ref: 'food:chicken_meat_raw', amount: 100, names: { az: expect.any(String) } });
    expect(plan.totals?.[0]?.totals.energy_kcal).toBeGreaterThan(0);
    // dish, photo, steps and the raw foods to buy (a food: its own weight; a recipe: ingredients per serving)
    const meals = plan.days?.[0]?.meals ?? [];
    expect(meals[2]).toMatchObject({ dish: 'X', photo: 'stew', steps: [], dishId: 'd.chicken_buckwheat' });
    expect(meals[1]).toMatchObject({ dishId: 'l.chicken_bulgur_soup', fluidMl: 300 });
    expect(meals[2]?.items[0]?.buy).toEqual([{ key: 'chicken_thigh_raw', names: expect.any(Object), grams: 120 }]);
  });

  it('sends no name and only verified catalog references to the LLM; allergy text marked as patient text', async () => {
    const s = await setup([PLAN], { dx: ['ckd'], allergies: 'qoz' });
    await s.generate();
    const user = s.provider.calls[0]?.user ?? '';
    expect(user).not.toContain('Test Pasiyent');
    expect(user).toContain('"allergies_patient_text":"qoz"');
    expect(user).toContain('l.chicken_bulgur_soup');
    expect(user).not.toContain('cheese_feta'); // excluded for kidney disease: dishes with feta are not offered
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

  it('without consent to AI processing no plan is generated and nothing goes to the provider (§19)', async () => {
    const { service, provider, patientId } = await setup([PLAN], { dx: ['ckd'], aiConsent: false });
    await expect(service.generate(patientId, USER, NOW)).rejects.toMatchObject({ code: 'consent_required' });
    expect(provider.calls).toHaveLength(0);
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

  describe('dish swaps (decision 2026-12-19: automatic, doctor sees, no new approval)', () => {
    // Lunch and dinner of a day have different main proteins; every dish within the weekly limits.
    const B2 = ['b.eggs_cucumber', 'b.veg_omelet', 'b.kuku_zucchini', 'b.oats_apple', 'b.oat_pancake', 'b.zucchini_egg_roll', 'b.pepper_baked_egg'];
    const L2 = ['l.chicken_bulgur_soup', 'l.beef_veg_soup', 'l.sturgeon_buckwheat', 'l.chicken_kebab_veg', 'l.kalam_dolma', 'l.chicken_vegetable_bowl', 'l.beef_veg_stew'];
    const D2 = ['d.beef_lula', 'd.chicken_buckwheat', 'd.beef_sac', 'd.salmon_veg', 'd.chicken_guvec', 'd.beef_pepper_skewers', 'd.sturgeon_cabbage'];
    const S2 = ['s.apple', 's.pear', 's.apple', 's.pear', 's.apple_walnut', 's.apple', 's.pear'];
    const PLAN2: AiMenu = {
      language: 'az',
      days: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ day: i + 1, meals: [meal('breakfast', B2[i]!), meal('lunch', L2[i]!), meal('dinner', D2[i]!), meal('snack', S2[i]!)] })),
    };
    const BEEF_LUNCH = ['l.beef_veg_soup', 'l.yarpaq_dolma_bulgur', 'l.kalam_dolma', 'l.beef_veg_stew', 'l.beef_eggplant_rolls', 'l.beef_cabbage_rolls', 'l.beef_buckwheat_pilaf', 'xh.dusbere'];

    /** An approved plan; the targets are loosened to "monitoring" so only the swap rules are tested here. */
    async function approved(tight?: 'sodium') {
      const s = await setup([PLAN2], { dx: ['ckd'] });
      const { started } = await s.generate();
      const stored = s.repo.plans[0]!;
      stored.targets.targets = stored.targets.targets.map((t) =>
        tight && t.nutrient === tight ? { ...t, status: 'ready' as const, min: null, max: 1 } : { ...t, status: 'monitoring' as const, min: null, max: null },
      );
      stored.outcome = 'requires_review';
      stored.findings = [];
      await s.service.review(s.patientId, started.id, { decision: 'approved' }, DOCTOR, NOW);
      return { ...s, planId: started.id };
    }

    it('only in an approved plan', async () => {
      const s = await setup([PLAN2], { dx: ['ckd'] });
      const { started } = await s.generate();
      await expect(s.service.swapOptions(s.patientId, started.id, 1, 1, NOW)).rejects.toThrow(NotFoundError);
    });

    it('options: same meal type, not the current dish, and the day keeps different main proteins at lunch and dinner', async () => {
      const s = await approved();
      const o = await s.service.swapOptions(s.patientId, s.planId, 1, 1, NOW);
      expect(o).toMatchObject({ mealType: 'lunch', currentDishId: 'l.chicken_bulgur_soup' });
      expect(o.options.length).toBeGreaterThan(0);
      const ids = o.options.map((x) => x.dishId);
      expect(ids.every((id) => id.startsWith('l.') || id.startsWith('xd.') || id.startsWith('xh.'))).toBe(true);
      expect(ids).not.toContain('l.chicken_bulgur_soup');
      // Day 1 dinner is beef: a beef lunch would break the rule.
      expect(ids.some((id) => BEEF_LUNCH.includes(id))).toBe(false);
      // Lunch dishes used elsewhere this week would exceed the weekly limit (1).
      expect(ids.some((id) => L2.includes(id))).toBe(false);
    });

    it('swap: applied for the patient, insert only, shown to the doctor with who and when', async () => {
      const s = await approved();
      const { options } = await s.service.swapOptions(s.patientId, s.planId, 1, 1, NOW);
      const pick = options[0]!;
      const after = await s.service.swap(s.patientId, s.planId, { day: 1, mealIndex: 1, dishId: pick.dishId }, USER, NOW);
      const lunch = after.days?.find((d) => d.day === 1)?.meals[1];
      expect(lunch).toMatchObject({ dishId: pick.dishId, mealType: 'lunch', steps: [] });
      expect(lunch?.items.length).toBeGreaterThan(0);
      expect(s.repo.swaps).toHaveLength(1);
      expect(s.repo.plans[0]!.resolved!.find((d) => d.day === 1)!.meals[1]!.dishId).toBe('l.chicken_bulgur_soup'); // the approved plan is unchanged
      const doctor = await s.service.getForDoctor(s.patientId, s.planId, NOW);
      expect(doctor.swaps).toEqual([expect.objectContaining({ day: 1, mealIndex: 1, fromDishId: 'l.chicken_bulgur_soup', toDishId: pick.dishId, swappedBy: USER })]);
      expect((await s.service.current(s.patientId, NOW))?.days?.find((d) => d.day === 1)?.meals[1]?.dishId).toBe(pick.dishId);
    });

    it('a swap that breaks a limit is refused (nothing fits a sodium limit of 1 mg)', async () => {
      const s = await approved('sodium');
      expect((await s.service.swapOptions(s.patientId, s.planId, 1, 1, NOW)).options).toEqual([]);
      await expect(s.service.swap(s.patientId, s.planId, { day: 1, mealIndex: 1, dishId: 'l.chicken_stuffed_pepper' }, USER, NOW)).rejects.toMatchObject({ code: 'swap_no_fit' });
      expect(s.repo.swaps).toHaveLength(0);
    });

    it('a meal that does not exist → not found', async () => {
      const s = await approved();
      await expect(s.service.swapOptions(s.patientId, s.planId, 1, 5, NOW)).rejects.toMatchObject({ message: expect.stringContaining('swap_meal_not_found') });
    });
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

  it('prescribed low protein (owner 2026-12-20): the doctor picks an approved range as it is; VLPD only with keto-analogues', async () => {
    const { targets, patientId } = await setup([PLAN], { dx: ['ckd'] });
    const view = await targets.targets(patientId, NOW, 'doctor');
    const options = view.targets.find((t) => t.nutrient === 'protein')?.alternatives.filter((a) => a.kind === 'prescription_only') ?? [];
    expect(options.map((o) => [o.ruleId, o.perKg, o.requiresKetoAnalogues])).toEqual([
      ['protein.ckd3_5_nd.low_protein', { min: 0.55, max: 0.6 }, false],
      ['protein.ckd3_5_nd.vlpd_keto', { min: 0.28, max: 0.43 }, true],
    ]);
    const vlpd = { nutrient: 'protein' as const, minPerKg: 0.28, maxPerKg: 0.43, ruleId: 'protein.ckd3_5_nd.vlpd_keto' };
    await expect(targets.setIndividualTarget(patientId, vlpd, USER, NOW)).rejects.toMatchObject({ code: 'prescription_keto_required' });
    await expect(targets.setIndividualTarget(patientId, { ...vlpd, minPerKg: 0.3, ketoAnalogues: true }, USER, NOW)).rejects.toMatchObject({ code: 'prescription_rule_unknown' });
    await expect(targets.setIndividualTarget(patientId, { ...vlpd, ruleId: 'protein.unknown', ketoAnalogues: true }, USER, NOW)).rejects.toMatchObject({ code: 'prescription_rule_unknown' });
    const after = await targets.setIndividualTarget(patientId, { ...vlpd, ketoAnalogues: true }, USER, NOW);
    expect(after.targets.find((t) => t.nutrient === 'protein')).toMatchObject({ status: 'prescribed' });
    expect(after.individualTargets.protein).toMatchObject({ min: 0.28, max: 0.43, ruleId: 'protein.ckd3_5_nd.vlpd_keto', ketoAnalogues: true });
  });

  it('transplant (owner 2026-12-14): no menu until the doctor sets the phase and the protein target', async () => {
    const { service, provider, targets, patientId } = await setup([PLAN], { dx: ['transplant'] });
    await expect(service.generate(patientId, USER, NOW)).rejects.toMatchObject({ code: 'targets_requires_clinician_review' });
    await targets.setTransplantPhase(patientId, { phase: 'stable' }, USER, NOW);
    await expect(service.generate(patientId, USER, NOW)).rejects.toMatchObject({ code: 'targets_require_doctor' });
    const view = await targets.setIndividualTarget(patientId, { nutrient: 'protein', minPerKg: 0.8, maxPerKg: 1 }, USER, NOW);
    expect(view.targets.find((t) => t.nutrient === 'protein')).toMatchObject({ status: 'prescribed', min: 56, max: 70 });
    expect(view.transplant).toMatchObject({ phase: 'stable', reconfirmDue: false });
    expect(view.guidance.map((g) => g.ruleId)).toContain('tx.all.food_safety');
    const later = new Date(NOW.getTime() + 60_000);
    await targets.setTransplantPhase(patientId, { phase: 'dysfunction', note: 'kreatinin artımı, səbəb araşdırılır' }, USER, later);
    await expect(service.generate(patientId, USER, later)).rejects.toMatchObject({ code: 'targets_requires_clinician_review' });
    expect(provider.calls).toHaveLength(0);
  });

  it('transplant early phase: the doctor is asked to reconfirm after 3 months, never moved automatically', async () => {
    const { targets, patientId } = await setup([PLAN], { dx: ['transplant'] });
    await targets.setTransplantPhase(patientId, { phase: 'early' }, USER, NOW);
    const later = new Date(NOW.getTime() + 95 * 86_400_000);
    expect((await targets.targets(patientId, later, 'doctor')).transplant).toMatchObject({ phase: 'early', reconfirmDue: true });
    expect((await targets.targets(patientId, NOW, 'doctor')).transplant).toMatchObject({ reconfirmDue: false });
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
