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
import { loadNutritionGuidelines } from '../../../common/clinical-rules/guidelines.loader.js';
import { NutritionService } from './nutrition.service.js';

const NOW = new Date('2026-12-02T10:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const DOCTOR = '22222222-2222-4222-8222-222222222222';
const intake: unknown = JSON.parse(
  readFileSync(new URL('../../../../content/questionnaires/intake.v10.json', import.meta.url), 'utf8'),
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
  const approved = loadNutritionGuidelines();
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

describe('NutritionService.fluidTarget with the real reference (nutrition-guidelines v8)', () => {
  it('hemodialysis: the app calculates no limit → monitoring; urine is shown, not used for a number', async () => {
    const { nutrition, diagnoses, urine, patientId } = await setup();
    await diagnoses(['hemodialysis']);
    await urine(300, '2026-11-30');
    const r = await nutrition.fluidTarget(patientId, NOW);
    expect(r.resolution).toMatchObject({ status: 'monitoring', reason: 'prescription_only', source: { sourceId: 'UKKA_HD' } });
    expect(r.intakeTarget).toBeNull();
    expect(r.remindToDrink).toBe(false);
    expect(r).toMatchObject({ ruleset: { key: 'nutrition-guidelines', version: 8, status: 'approved' }, engineVersion: 4 });
    expect(r.inputs.residualUrine).toEqual({ volumeMl: 300, measuredOn: '2026-11-30', fresh: true });
  });

  it("hemodialysis: the dialysis team's limit is the tracked number", async () => {
    const { nutrition, diagnoses, patientId } = await setup();
    await diagnoses(['hemodialysis']);
    const r = await nutrition.prescribe(patientId, { kind: 'maximum', ml: 900 }, DOCTOR, NOW);
    expect(r.resolution).toMatchObject({ status: 'prescribed' });
    expect(r.intakeTarget).toEqual({ kind: 'maximum', ml: 900 });
    const cleared = await nutrition.clearPrescription(patientId, DOCTOR, new Date('2026-12-02T11:00:00Z'));
    expect(cleared.resolution.status).toBe('monitoring');
  });

  it('kidney stones: urine-volume target > 2.5 L (EAU 2025), no intake norm, drink reminders on', async () => {
    const { nutrition, diagnoses, patientId } = await setup();
    await diagnoses(['stones'], true);
    const r = await nutrition.fluidTarget(patientId, NOW);
    expect(r.resolution).toMatchObject({
      status: 'guideline',
      recommendations: [{ parameter: 'urine_volume', ml: 2500, upperMl: null, source: { sourceId: 'EAU_UROLITHIASIS_2025', approval: 'approved' } }],
    });
    expect(r.intakeTarget).toBeNull();
    expect(r.remindToDrink).toBe(true);
  });

  it('stones + hemodialysis: the stone target is never applied to dialysis → monitoring', async () => {
    const { nutrition, diagnoses, patientId } = await setup();
    await diagnoses(['stones', 'hemodialysis']);
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution.status).toBe('monitoring');
  });

  it('CKD alone → no_rule; diagnoses unanswered → incomplete_data', async () => {
    const { nutrition, diagnoses, patientId } = await setup();
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution.status).toBe('incomplete_data');
    await diagnoses(['ckd']);
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution.status).toBe('no_rule');
  });

  it('draft rules are blocked unless allowed; a prescription still applies', async () => {
    const { nutrition, diagnoses, patientId } = await setup(false, true);
    await diagnoses(['stones']);
    expect((await nutrition.fluidTarget(patientId, NOW)).resolution.status).toBe('blocked');
    const r = await nutrition.prescribe(patientId, { kind: 'minimum', ml: 2500 }, DOCTOR, NOW);
    expect(r.intakeTarget).toEqual({ kind: 'minimum', ml: 2500 });
  });
});

describe('NutritionService.idwgMonitor (hemodialysis monitor)', () => {
  it('estimated UF rate from the session duration; above 10 ml/h/kg is a soft alert', async () => {
    const { nutrition, dialysis, patientId } = await setup();
    await dialysis.addDryWeight(patientId, { weightKg: 70, effectiveFrom: '2026-11-01' }, USER, NOW);
    await dialysis.addSession(patientId, { sessionDate: '2026-11-26', preWeightKg: 72, postWeightKg: 70 }, USER, NOW);
    // +3.5 kg over 4 h at 70 kg → 12.5 ml/h/kg
    await dialysis.addSession(patientId, { sessionDate: '2026-11-28', preWeightKg: 73.5, postWeightKg: 70.5, durationMinutes: 240 }, USER, NOW);
    // +2.1 kg, no duration → no rate (never guessed)
    await dialysis.addSession(patientId, { sessionDate: '2026-11-30', preWeightKg: 72.6 }, USER, NOW);
    const m = await nutrition.idwgMonitor(patientId, NOW);
    expect(m.ufRate.alertAboveMlPerHourPerKg).toBe(10);
    expect(m.entries.map((e) => [e.sessionDate, e.ufRateMlPerHourPerKg, e.ufRateAlert])).toEqual([
      ['2026-11-28', 12.5, true],
      ['2026-11-30', null, false],
    ]);
    // "Sustained" = 2 consecutive sessions (owner decision 2026-12-13): evaluated, not above here.
    expect(m.aboveTargetWeight.alert).toBe(false);
  });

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

  it('owner 2026-12-20: ≥ 1 kg per day between sessions (early) and IDWG ≥ 4.5 % of dry weight (stronger)', async () => {
    const { nutrition, dialysis, patientId } = await setup();
    await dialysis.addDryWeight(patientId, { weightKg: 70, effectiveFrom: '2026-11-01' }, USER, NOW);
    await dialysis.addSession(patientId, { sessionDate: '2026-11-20', preWeightKg: 72, postWeightKg: 70 }, USER, NOW);
    await dialysis.addSession(patientId, { sessionDate: '2026-11-22', preWeightKg: 72.2, postWeightKg: 70 }, USER, NOW); // +2.2 kg in 2 days, 3.1 %
    await dialysis.addSession(patientId, { sessionDate: '2026-11-25', preWeightKg: 73.2, postWeightKg: 70 }, USER, NOW); // +3.2 kg in 3 days, 4.6 %
    await dialysis.addSession(patientId, { sessionDate: '2026-11-27', preWeightKg: 71.5 }, USER, NOW); // +1.5 kg in 2 days
    const m = await nutrition.idwgMonitor(patientId, NOW);
    expect(m.perDay).toMatchObject({ alertAtKg: 1 });
    expect(m.severe).toMatchObject({ alertPercent: 4.5 });
    expect(m.entries.map((e) => [e.sessionDate, e.perDayKg, e.perDayAlert, e.alert, e.severeAlert])).toEqual([
      ['2026-11-22', 1.1, true, false, false],
      ['2026-11-25', 1.07, true, true, true],
      ['2026-11-27', 0.75, false, false, false],
    ]);
  });
});
