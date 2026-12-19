import { InMemoryClinicalPlanRepository } from '../../nutrition/infrastructure/clinical-plan.repositories.js';
import { StonesService } from '../../stones/application/stones.service.js';
import { InMemoryStoneRepository } from '../../stones/infrastructure/stones.repositories.js';
import { readFileSync } from 'node:fs';
import { createAssessmentSchema, createFoodLogSchema } from '@clinic/domain';
import { loadMonitoringRules, loadNutritionGuidelines } from '../../../common/clinical-rules/guidelines.loader.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { InMemoryDialysisRepository } from '../../dialysis/infrastructure/dialysis.repositories.js';
import { FoodLogsService } from '../../food-logs/application/food-logs.service.js';
import { InMemoryFoodLogRepository } from '../../food-logs/infrastructure/food-log.repositories.js';
import { FoodsService } from '../../foods/application/foods.service.js';
import { InMemoryFoodRepository } from '../../foods/infrastructure/food.repositories.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { InMemoryLabResultRepository } from '../../labs/infrastructure/in-memory-lab-result.repository.js';
import { FoodCatalogService } from '../../meal-plans/application/food-catalog.service.js';
import { loadMealValidationRuleset } from '../../meal-plans/infrastructure/meal-plan-content.loader.js';
import { NutrientTargetsService } from '../../nutrition/application/nutrient-targets.service.js';
import { InMemoryNutrientPrescriptionRepository } from '../../nutrition/infrastructure/nutrient-prescription.repositories.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import {
  InMemoryQuestionnaireAnswerRepository,
  InMemoryQuestionnaireVersionRepository,
} from '../../questionnaires/infrastructure/in-memory-questionnaire.repositories.js';
import { RecipesService } from '../../recipes/application/recipes.service.js';
import { InMemoryRecipeRepository } from '../../recipes/infrastructure/recipe.repositories.js';
import { VitalsService } from '../../vitals/application/vitals.service.js';
import { InMemoryVitalsRepository } from '../../vitals/infrastructure/vitals.repositories.js';
import { WeightsService } from '../../weights/application/weights.service.js';
import { InMemoryWeightRepository } from '../../weights/infrastructure/weight.repositories.js';
import { InMemoryAssessmentRepository } from '../infrastructure/assessment.repositories.js';
import { MonitoringService } from './monitoring.service.js';

// 2026-12-05 12:00 in Baku.
const NOW = new Date('2026-12-05T08:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const DOCTOR = '22222222-2222-4222-8222-222222222222';
const read = (p: string): unknown => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const at = (date: string) => `${date}T08:00:00.000Z`;

async function setup() {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Test', birthDate: new Date('1960-03-10'), sex: 'male' });
  const labs = new LabsService(new InMemoryLabResultRepository(), patients);
  const questionnaires = new QuestionnairesService(new InMemoryQuestionnaireVersionRepository(), new InMemoryQuestionnaireAnswerRepository(), { allowDraft: true }, patients, labs);
  await questionnaires.publish(read('../../../../content/questionnaires/intake.v10.json'), NOW);
  const { version } = await questionnaires.state(patient.id, 'intake', NOW);
  await questionnaires.save(
    patient.id,
    'intake',
    { versionId: version.id, answers: { 'core.has_diabetes': { value: false }, 'dx.conditions': { value: ['hemodialysis'] }, 'core.height': { value: 175 }, 'core.weight': { value: 72 } } },
    USER,
    NOW,
  );
  const foods = new FoodsService(new InMemoryFoodRepository());
  await foods.import(read('../../../../content/foods/foods.v1.json'), NOW);
  await foods.verify([], 'Dr. Test', NOW);
  const recipes = new RecipesService(new InMemoryRecipeRepository(), foods);
  await recipes.import(read('../../../../content/recipes/recipes.v2.json'), NOW);
  const dialysis = new DialysisService(new InMemoryDialysisRepository(), patients);
  const targets = new NutrientTargetsService(loadNutritionGuidelines(), { allowDraft: false }, new InMemoryNutrientPrescriptionRepository(), questionnaires, dialysis, labs, patients, new StonesService(new InMemoryStoneRepository(), loadNutritionGuidelines(), patients), new InMemoryClinicalPlanRepository());
  const foodLogs = new FoodLogsService(new InMemoryFoodLogRepository(), new FoodCatalogService(loadMealValidationRuleset(), recipes, foods), targets, patients);
  const service = new MonitoringService(loadMonitoringRules(), { allowDraft: false }, new InMemoryAssessmentRepository(), targets, foodLogs, dialysis, labs, patients, new WeightsService(new InMemoryWeightRepository(), patients), new VitalsService(new InMemoryVitalsRepository(), patients));
  const eat = (date: string) =>
    foodLogs.add(patient.id, createFoodLogSchema.parse({ ref: 'recipe:plov_lamb', amount: 1, unit: 'serving', mealType: 'lunch', eatenAt: at(date) }), USER, NOW);
  return { service, dialysis, labs, eat, patientId: patient.id };
}

describe('MonitoringService', () => {
  it('3-day food record on hemodialysis: dialysis and non-dialysis days shown separately, per kg of dry weight', async () => {
    const s = await setup();
    await s.dialysis.addDryWeight(s.patientId, { weightKg: 70, effectiveFrom: '2026-11-01' }, USER, NOW);
    await s.dialysis.addSession(s.patientId, { sessionDate: '2026-12-02', preWeightKg: 72.5, postWeightKg: 70.2 }, USER, NOW);
    await s.eat('2026-12-01');
    await s.eat('2026-12-02');
    let o = await s.service.overview(s.patientId, NOW, 'patient');
    expect(o.diary).toMatchObject({ status: 'incomplete', loggedDays: 2, missing: { days: 1, dialysisDay: false, nonDialysisDay: false } });
    await s.eat('2026-12-04');
    o = await s.service.overview(s.patientId, NOW, 'patient');
    expect(o.diary).toMatchObject({ status: 'complete', split: true });
    if (o.diary.status !== 'complete') throw new Error('x');
    expect(o.diary.groups.map((g) => [g.kind, g.dates])).toEqual([
      ['dialysis', ['2026-12-02']],
      ['non_dialysis', ['2026-12-01', '2026-12-04']],
    ]);
    expect(o).not.toHaveProperty('lastSga');
  });

  it('reminders follow the clinician records; SGA is stored as entered and shown to the doctor', async () => {
    const s = await setup();
    let o = await s.service.overview(s.patientId, NOW, 'doctor');
    expect(o.reminders.map((r) => [r.kind, r.overdue])).toEqual([
      ['fluid_assessment', true],
      ['nutrition_screening', true],
    ]);
    await s.service.addAssessment(s.patientId, createAssessmentSchema.parse({ kind: 'fluid_assessment', assessedOn: '2026-12-01', stable: true }), DOCTOR, NOW);
    await s.service.addAssessment(s.patientId, createAssessmentSchema.parse({ kind: 'sga', assessedOn: '2026-12-01', sgaRating: 'B', note: 'yüngül' }), DOCTOR, NOW);
    o = await s.service.overview(s.patientId, NOW, 'doctor');
    expect(o.reminders[0]).toMatchObject({ kind: 'fluid_assessment', dueOn: '2027-03-01', overdue: false });
    expect(o).toMatchObject({ lastSga: { rating: 'B', assessedOn: '2026-12-01', note: 'yüngül' } });
  });

  it('albumin below the laboratory range: no message (rejected by the clinical owner 2026-12-13)', async () => {
    const s = await setup();
    await s.labs.add(s.patientId, { type: 'albumin', value: 33, unit: 'g/L', takenAt: new Date('2026-12-01T08:00:00.000Z'), referenceLow: 35, referenceHigh: 52 }, { userId: USER, role: 'patient' }, NOW);
    const o = await s.service.overview(s.patientId, NOW, 'patient');
    expect(o.pew).toMatchObject({ status: 'evaluated', message: null });
    if (o.pew.status !== 'evaluated') throw new Error('x');
    expect(o.pew.signals).toEqual([]);
  });
});
