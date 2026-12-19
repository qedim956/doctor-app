import { ConsentsService } from '../../consents/application/consents.service.js';
import { InMemoryConsentRepository, loadConsentDocuments } from '../../consents/infrastructure/consent.repositories.js';
import { readFileSync } from 'node:fs';
import { ASSISTANT_LIMITS } from '@clinic/domain';
import { loadNutritionGuidelines } from '../../../common/clinical-rules/guidelines.loader.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { InMemoryDialysisRepository } from '../../dialysis/infrastructure/dialysis.repositories.js';
import { FoodsService } from '../../foods/application/foods.service.js';
import { InMemoryFoodRepository } from '../../foods/infrastructure/food.repositories.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { InMemoryLabResultRepository } from '../../labs/infrastructure/in-memory-lab-result.repository.js';
import { FoodCatalogService } from '../../meal-plans/application/food-catalog.service.js';
import { MealPlansService } from '../../meal-plans/application/meal-plans.service.js';
import type { MealPlanProvider } from '../../meal-plans/domain/meal-plan.js';
import { loadDishTemplates, loadMealPlanPrompt, loadMealValidationRuleset } from '../../meal-plans/infrastructure/meal-plan-content.loader.js';
import { InMemoryMealPlanRepository } from '../../meal-plans/infrastructure/meal-plan.repositories.js';
import { NutrientTargetsService } from '../../nutrition/application/nutrient-targets.service.js';
import { InMemoryClinicalPlanRepository } from '../../nutrition/infrastructure/clinical-plan.repositories.js';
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
import { StonesService } from '../../stones/application/stones.service.js';
import { InMemoryStoneRepository } from '../../stones/infrastructure/stones.repositories.js';
import { AssistantError, type AssistantPrompt, type AssistantProvider, newAssistantMessage } from '../domain/assistant.js';
import { ASSISTANT_PROMPT_FILE, loadAssistantPrompt } from '../infrastructure/assistant-prompt.loader.js';
import { InMemoryAssistantRepository } from '../infrastructure/assistant.repositories.js';
import { AssistantService } from './assistant.service.js';

const NOW = new Date('2026-12-19T10:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const read = (p: string): unknown => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

type Call = Parameters<AssistantProvider['answer']>[0];
class FakeProvider implements AssistantProvider {
  readonly calls: Call[] = [];
  constructor(private readonly fail?: Error) {}
  async answer(input: Call) {
    this.calls.push(input);
    if (this.fail) throw this.fail;
    return { text: `cavab ${this.calls.length}`, model: 'fake-model', inputTokens: 100, outputTokens: 20 };
  }
}
const noMenus: MealPlanProvider = {
  propose: () => Promise.reject(new Error('not used')),
};

// The food database is read only here: import it once for every test (keeps the suite light).
let foodsOnce: Promise<FoodsService> | null = null;
const sharedFoods = () =>
  (foodsOnce ??= (async () => {
    const f = new FoodsService(new InMemoryFoodRepository());
    await f.import(read('../../../../content/foods/foods.v1.json'), NOW);
    return f;
  })());

async function setup(opts: { approval?: AssistantPrompt['approval']; allowDraft?: boolean; fail?: Error; aiConsent?: boolean } = {}) {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Gizli Ad Soyad', birthDate: new Date('1960-03-10'), sex: 'male' });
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
  await questionnaires.save(
    patient.id,
    'intake',
    {
      versionId: version.id,
      answers: {
        'core.has_diabetes': { value: true },
        'dx.conditions': { value: ['ckd'] },
        'ckd.stage': { value: 'g3a' },
        'core.height': { value: 170 },
        'core.weight': { value: 70 },
        'core.activity': { value: 'moderate' },
        'core.allergies': { value: 'qoz' },
      },
    },
    USER,
    NOW,
  );
  const foods = await sharedFoods();
  const recipes = new RecipesService(new InMemoryRecipeRepository(), foods);
  const guidelines = loadNutritionGuidelines();
  const targets = new NutrientTargetsService(
    guidelines,
    { allowDraft: opts.allowDraft ?? false },
    new InMemoryNutrientPrescriptionRepository(),
    questionnaires,
    new DialysisService(new InMemoryDialysisRepository(), patients),
    labs,
    patients,
    new StonesService(new InMemoryStoneRepository(), guidelines, patients),
    new InMemoryClinicalPlanRepository(),
  );
  const consents = new ConsentsService(new InMemoryConsentRepository(), loadConsentDocuments(), patients);
  if (opts.aiConsent !== false) await consents.decide(patient.id, USER, { kind: 'ai_processing', version: 1, granted: true }, 'az', NOW);
  const mealPlans = new MealPlansService(
    new InMemoryMealPlanRepository(),
    noMenus,
    loadMealValidationRuleset(),
    loadMealPlanPrompt(),
    loadDishTemplates(),
    targets,
    new FoodCatalogService(loadMealValidationRuleset(), recipes, foods),
    questionnaires,
    patients,
    consents,
  );
  const provider = new FakeProvider(opts.fail);
  const repo = new InMemoryAssistantRepository();
  const prompt: AssistantPrompt = { ...loadAssistantPrompt(), approval: opts.approval ?? 'approved' };
  const service = new AssistantService(repo, provider, prompt, targets, mealPlans, foods, patients, consents);
  return { service, provider, repo, patientId: patient.id };
}

describe('AI assistant', () => {
  it('a prompt awaiting clinical approval does not answer without the development flag (CLAUDE.md §7); assistant.v1 is approved', async () => {
    expect(ASSISTANT_PROMPT_FILE.approval).toBe('approved');
    const { service, provider, patientId } = await setup({ approval: 'requires_approval' });
    await expect(service.ask(patientId, USER, 'Nə yeyə bilərəm?', 'az', NOW)).rejects.toMatchObject({ code: 'assistant_not_approved' });
    expect(provider.calls).toHaveLength(0);
    expect((await service.list(patientId)).available).toBe(false);
    const dev = await setup({ approval: 'requires_approval', allowDraft: true });
    await expect(dev.service.ask(dev.patientId, USER, 'Salam', 'az', NOW)).resolves.toBeDefined();
  });

  it('stores the question and the answer with versions; the list is newest first', async () => {
    const { service, repo, patientId } = await setup();
    const r = await service.ask(patientId, USER, '  Səhər nə yeyim?  ', 'az', NOW);
    expect(r.question).toMatchObject({ role: 'patient', text: 'Səhər nə yeyim?' });
    expect(r.answer).toMatchObject({ role: 'assistant', text: 'cavab 1' });
    expect(repo.rows.find((m) => m.role === 'assistant')).toMatchObject({ model: 'fake-model', promptVersion: 'assistant.v1', inputTokens: 100, outputTokens: 20 });
    const list = await service.list(patientId);
    expect(list.items.map((m) => m.role)).toEqual(['assistant', 'patient']);
    expect(list.available).toBe(true);
  });

  it('context: approved targets and food lists, allergies as data; never the name or identifiers (§10 AI input)', async () => {
    const { service, provider, patientId } = await setup();
    await service.ask(patientId, USER, 'Çörək yeyə bilərəm?', 'az', NOW);
    const call = provider.calls[0]!;
    expect(call.context).not.toContain('Gizli');
    expect(call.context).not.toContain(patientId);
    const ctx = JSON.parse(call.context) as Record<string, unknown> & { foods: { excluded: string[] }; targets: Array<Record<string, unknown>> };
    expect(ctx).toMatchObject({ language: 'az', pathways: expect.arrayContaining(['diabetes', 'ckd']), allergies_patient_text: 'qoz', current_menu: null });
    // Diabetes list: sugar, white bread … are excluded (approved food-choice rules).
    expect(ctx.foods.excluded.length).toBeGreaterThan(0);
    // A number is only given where the engine has one.
    for (const t of ctx.targets) {
      if (t.status !== 'ready' && t.status !== 'prescribed') expect(t).not.toHaveProperty('min');
    }
  });

  it('history: earlier messages go back oldest first, starting with a patient turn', async () => {
    const { service, provider, patientId } = await setup();
    await service.ask(patientId, USER, 'Birinci', 'az', NOW);
    await service.ask(patientId, USER, 'İkinci', 'az', new Date(NOW.getTime() + 60_000));
    expect(provider.calls[1]!.history).toEqual([
      { role: 'user', text: 'Birinci' },
      { role: 'assistant', text: 'cavab 1' },
    ]);
    expect(provider.calls[1]!.question).toBe('İkinci');
  });

  it(`at most ${ASSISTANT_LIMITS.perDay} questions a day`, async () => {
    const { service, repo, provider, patientId } = await setup();
    for (let i = 0; i < ASSISTANT_LIMITS.perDay; i++) {
      repo.rows.push(newAssistantMessage({ patientId, role: 'patient', text: `s${i}`, authorUserId: USER }, new Date(NOW.getTime() - 3_600_000)));
    }
    await expect(service.ask(patientId, USER, 'Daha bir', 'az', NOW)).rejects.toMatchObject({ code: 'assistant_limit' });
    expect(provider.calls).toHaveLength(0);
    // Yesterday's questions do not count.
    await expect(service.ask(patientId, USER, 'Sabah', 'az', new Date(NOW.getTime() + 86_400_000))).resolves.toBeDefined();
  });

  it('without consent to AI processing nothing is sent to the provider (CLAUDE.md §19)', async () => {
    const { service, provider, patientId } = await setup({ aiConsent: false });
    await expect(service.ask(patientId, USER, 'Salam', 'az', NOW)).rejects.toMatchObject({ code: 'consent_required' });
    expect(provider.calls).toHaveLength(0);
  });

  it('a provider failure stores nothing and keeps the code for the client', async () => {
    const { service, repo, patientId } = await setup({ fail: new AssistantError('x', 'ai_unavailable') });
    await expect(service.ask(patientId, USER, 'Salam', 'az', NOW)).rejects.toMatchObject({ code: 'ai_unavailable' });
    expect(repo.rows).toHaveLength(0);
  });
});
