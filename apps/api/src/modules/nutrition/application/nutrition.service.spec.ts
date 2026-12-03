import { readFileSync } from 'node:fs';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { InMemoryDialysisRepository } from '../../dialysis/infrastructure/dialysis.repositories.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { InMemoryLabResultRepository } from '../../labs/infrastructure/in-memory-lab-result.repository.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import {
  InMemoryQuestionnaireAnswerRepository,
  InMemoryQuestionnaireVersionRepository,
} from '../../questionnaires/infrastructure/in-memory-questionnaire.repositories.js';
import { InMemoryFluidPrescriptionRepository } from '../infrastructure/fluid-prescription.repositories.js';
import { loadFluidRuleset } from '../infrastructure/fluid-ruleset.loader.js';
import { NutritionService } from './nutrition.service.js';

const NOW = new Date('2026-12-02T10:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const DOCTOR = '22222222-2222-4222-8222-222222222222';
const intake: unknown = JSON.parse(
  readFileSync(new URL('../../../../content/questionnaires/intake.v5.json', import.meta.url), 'utf8'),
);

async function setup(allowDraft = true, asDraft = false) {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Kamran Əliyev', birthDate: new Date('1960-03-10'), sex: 'male' });
  const questionnaires = new QuestionnairesService(
    new InMemoryQuestionnaireVersionRepository(),
    new InMemoryQuestionnaireAnswerRepository(),
    { allowDraft: true },
    patients,
    new LabsService(new InMemoryLabResultRepository(), patients),
  );
  await questionnaires.publish(intake, NOW);
  const { version } = await questionnaires.state(patient.id, 'intake', NOW);
  const dialysis = new DialysisService(new InMemoryDialysisRepository(), patients);
  const approved = loadFluidRuleset();
  const ruleset = asDraft ? { ...approved, status: 'draft' as const, approvedBy: undefined, approvedAt: undefined } : approved;
  const nutrition = new NutritionService(
    ruleset,
    { allowDraft },
    new InMemoryFluidPrescriptionRepository(),
    questionnaires,
    dialysis,
    patients,
  );
  const diagnoses = (dx: string[], diabetes = false) =>
    questionnaires.save(
      patient.id,
      'intake',
      { versionId: version.id, answers: { 'core.has_diabetes': { value: diabetes }, 'dx.conditions': { value: dx } } },
      USER,
      NOW,
    );
  const urine = (volumeMl: number, measuredOn: string) =>
    dialysis.addUrineOutput(patient.id, { volumeMl, periodHours: 24, measuredOn }, USER, NOW);
  return { nutrition, dialysis, diagnoses, urine, patientId: patient.id };
}

describe('NutritionService.fluidTarget with the real draft ruleset (fluid v2)', () => {
  it('hemodialysis: measured 24-h urine + 500 mL as a maximum, with its basis and inputs', async () => {
    const { nutrition, diagnoses, urine, patientId } = await setup();
    await diagnoses(['hemodialysis']);
    await urine(300, '2026-11-30');
    const r = await nutrition.fluidTarget(patientId, NOW);
    expect(r.resolution).toMatchObject({ status: 'guideline', recommendations: [{ ml: 800, basis: '300 ml sidik + 500 ml' }] });
    expect(r.intakeTarget).toEqual({ kind: 'maximum', ml: 800 });
    expect(r.remindToDrink).toBe(false);
    expect(r).toMatchObject({ ruleset: { version: 2, status: 'approved' }, engineVersion: 2 });
    expect(r.inputs.residualUrine).toEqual({ volumeMl: 300, measuredOn: '2026-11-30', fresh: true });
  });

  it('hemodialysis without urine, or with an outdated one → incomplete_data (never 0 mL)', async () => {
    const { nutrition, diagnoses, urine, patientId } = await setup();
    await diagnoses(['hemodialysis']);
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution.status).toBe('incomplete_data');
    await urine(300, '2026-08-01'); // older than 3 months
    const r = await nutrition.fluidTarget(patientId, NOW);
    expect(r.resolution.status).toBe('incomplete_data');
    expect(r.inputs.residualUrine).toMatchObject({ fresh: false });
  });

  it('kidney stones: urine-volume target 2.0–2.5 L (EAU 2026), no intake norm, drink reminders on', async () => {
    const { nutrition, diagnoses, patientId } = await setup();
    await diagnoses(['stones'], true);
    const r = await nutrition.fluidTarget(patientId, NOW);
    expect(r.resolution).toMatchObject({
      status: 'guideline',
      recommendations: [{ parameter: 'urine_volume', ml: 2000, upperMl: 2500, source: { guideline: 'EAU Guidelines on Urolithiasis' } }],
    });
    expect(r.intakeTarget).toBeNull();
    expect(r.remindToDrink).toBe(true);
  });

  it('stones + hemodialysis → conflict for the doctor; then the prescription wins', async () => {
    const { nutrition, diagnoses, urine, patientId } = await setup();
    await diagnoses(['stones', 'hemodialysis']);
    await urine(500, '2026-11-30');
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution).toMatchObject({
      status: 'requires_clinician_review',
      reason: 'min_max_conflict',
    });
    const r = await nutrition.prescribe(patientId, { kind: 'maximum', ml: 900 }, DOCTOR, NOW);
    expect(r.resolution).toMatchObject({ status: 'prescribed', conflict: true });
    expect(r.intakeTarget).toEqual({ kind: 'maximum', ml: 900 });
    const cleared = await nutrition.clearPrescription(patientId, DOCTOR, new Date('2026-12-02T11:00:00Z'));
    expect(cleared.resolution.status).toBe('requires_clinician_review');
  });

  it('CKD alone → no_rule (no fluid volume in KDIGO 2024); diagnoses unanswered → incomplete_data', async () => {
    const { nutrition, diagnoses, patientId } = await setup();
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution.status).toBe('incomplete_data');
    await diagnoses(['ckd']);
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution.status).toBe('no_rule');
  });

  it('the real ruleset is approved by the clinical owner', () => {
    expect(loadFluidRuleset()).toMatchObject({ status: 'approved', approvedBy: 'Dr. Leyla Elmarlı Babayeva', approvedAt: '2026-12-02' });
  });

  it('draft rules are blocked unless allowed; a prescription still applies', async () => {
    const { nutrition, diagnoses, patientId } = await setup(false, true);
    await diagnoses(['stones']);
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution.status).toBe('blocked');
    const r = await nutrition.prescribe(patientId, { kind: 'minimum', ml: 2500 }, DOCTOR, NOW);
    expect(r.intakeTarget).toEqual({ kind: 'minimum', ml: 2500 });
  });
});

describe('NutritionService.idwgMonitor (InterdialyticWeightGainMonitor)', () => {
  it('flags IDWG ≥ 4 % of dry weight; a missing value is not an alert', async () => {
    const { nutrition, dialysis, patientId } = await setup();
    await dialysis.addDryWeight(patientId, { weightKg: 70, effectiveFrom: '2026-11-01' }, USER, NOW);
    await dialysis.addSession(patientId, { sessionDate: '2026-11-26', preWeightKg: 72, postWeightKg: 70 }, USER, NOW);
    await dialysis.addSession(patientId, { sessionDate: '2026-11-28', preWeightKg: 72.9, postWeightKg: 70.2 }, USER, NOW); // +2.9 kg = 4.1 %
    await dialysis.addSession(patientId, { sessionDate: '2026-11-30', preWeightKg: 72.0 }, USER, NOW); // +1.8 kg = 2.6 %
    const m = await nutrition.idwgMonitor(patientId, NOW);
    expect(m.alertPercent).toBe(4);
    expect(m.entries.map((e) => [e.sessionDate, e.percentOfDryWeight, e.alert])).toEqual([
      ['2026-11-28', 4.1, true],
      ['2026-11-30', 2.6, false],
    ]);
  });
});
