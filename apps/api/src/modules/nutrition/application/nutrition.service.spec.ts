import { readFileSync } from 'node:fs';
import { LabsService } from '../../labs/application/labs.service.js';
import { InMemoryLabResultRepository } from '../../labs/infrastructure/in-memory-lab-result.repository.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import {
  InMemoryQuestionnaireAnswerRepository,
  InMemoryQuestionnaireVersionRepository,
} from '../../questionnaires/infrastructure/in-memory-questionnaire.repositories.js';
import { loadFluidRuleset } from '../infrastructure/fluid-ruleset.loader.js';
import { NutritionService } from './nutrition.service.js';

const NOW = new Date('2026-12-02T10:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const intake: unknown = JSON.parse(
  readFileSync(new URL('../../../../content/questionnaires/intake.v3.json', import.meta.url), 'utf8'),
);

async function setup(allowDraft = true) {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' });
  const questionnaires = new QuestionnairesService(
    new InMemoryQuestionnaireVersionRepository(),
    new InMemoryQuestionnaireAnswerRepository(),
    { allowDraft: true },
    patients,
    new LabsService(new InMemoryLabResultRepository(), patients),
  );
  await questionnaires.publish(intake, NOW);
  const { version } = await questionnaires.state(patient.id, 'intake', NOW);
  const answer = (answers: Record<string, unknown>) =>
    questionnaires.save(patient.id, 'intake', { versionId: version.id, answers: answers as never }, USER, NOW);
  const nutrition = new NutritionService(loadFluidRuleset(), { allowDraft }, questionnaires);
  return { nutrition, answer, patientId: patient.id };
}

describe('NutritionService.fluidTarget with the real draft ruleset', () => {
  it('kidney stones → minimum 2500 mL from EAU 2026, with versions and inputs', async () => {
    const { nutrition, answer, patientId } = await setup();
    await answer({ 'core.has_diabetes': { value: false }, 'dx.conditions': { value: ['stones'] } });
    const r = await nutrition.fluidTarget(patientId, NOW);
    expect(r).toMatchObject({
      status: 'ready',
      target: { kind: 'minimum', ml: 2500, ruleId: 'fluid.stones.general_minimum', source: { guideline: 'EAU Guidelines on Urolithiasis', version: '2026' } },
      ruleset: { key: 'fluid', version: 1, status: 'draft' },
      inputs: { questionnaireVersion: 3, profiles: ['stones'] },
      engineVersion: 1,
      calculatedAt: NOW,
    });
  });

  it('stones + diabetes → the stones target (diabetes has no fluid rule)', async () => {
    const { nutrition, answer, patientId } = await setup();
    await answer({ 'core.has_diabetes': { value: true }, 'dx.conditions': { value: ['stones'] } });
    expect((await nutrition.fluidTarget(patientId, NOW)).target?.ml).toBe(2500);
  });

  it('stones + CKD → requires clinician review, no number', async () => {
    const { nutrition, answer, patientId } = await setup();
    await answer({ 'core.has_diabetes': { value: false }, 'dx.conditions': { value: ['ckd', 'stones'] } });
    expect(await nutrition.fluidTarget(patientId, NOW)).toMatchObject({ status: 'requires_clinician_review', target: null });
  });

  it('CKD alone → no_rule (no fluid volume in KDIGO 2024)', async () => {
    const { nutrition, answer, patientId } = await setup();
    await answer({ 'core.has_diabetes': { value: false }, 'dx.conditions': { value: ['ckd'] } });
    expect((await nutrition.fluidTarget(patientId, NOW)).status).toBe('no_rule');
  });

  it('diagnoses not answered yet → incomplete_data', async () => {
    const { nutrition, patientId } = await setup();
    expect((await nutrition.fluidTarget(patientId, NOW)).status).toBe('incomplete_data');
  });

  it('draft rules are blocked unless explicitly allowed', async () => {
    const { nutrition, answer, patientId } = await setup(false);
    await answer({ 'core.has_diabetes': { value: false }, 'dx.conditions': { value: ['stones'] } });
    expect(await nutrition.fluidTarget(patientId, NOW)).toMatchObject({ status: 'blocked', target: null });
  });
});
