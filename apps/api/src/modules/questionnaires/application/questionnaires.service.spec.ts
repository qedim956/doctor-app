import { readFileSync } from 'node:fs';
import { DomainError, NotFoundError } from '../../../common/errors.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { LabResult } from '../../labs/domain/lab-result.js';
import type { LabResultRepository } from '../../labs/domain/lab-result.repository.js';
import { InMemoryLabResultRepository } from '../../labs/infrastructure/in-memory-lab-result.repository.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import {
  InMemoryQuestionnaireAnswerRepository,
  InMemoryQuestionnaireVersionRepository,
} from '../infrastructure/in-memory-questionnaire.repositories.js';
import {
  InvalidAnswersError,
  QuestionnairesService,
  QuestionnaireVersionChangedError,
} from './questionnaires.service.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const intake: unknown = JSON.parse(
  readFileSync(new URL('../../../../content/questionnaires/intake.v10.json', import.meta.url), 'utf8'),
);

async function setup(options: { allowDraft?: boolean; asDraft?: boolean; labs?: Array<{ type: 'creatinine' | 'potassium'; takenAt: string }> } = {}) {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' });
  const labResults = (options.labs ?? []).map((l) =>
    LabResult.create({ patientId: patient.id, type: l.type, value: 1.2, unit: l.type === 'creatinine' ? 'mg/dL' : 'mmol/L', takenAt: new Date(l.takenAt) }, NOW),
  );
  const labRepo: LabResultRepository = new InMemoryLabResultRepository(labResults);
  const answers = new InMemoryQuestionnaireAnswerRepository();
  const service = new QuestionnairesService(
    new InMemoryQuestionnaireVersionRepository(),
    answers,
    { allowDraft: options.allowDraft ?? true },
    patients,
    new LabsService(labRepo, patients),
  );
  const definition = options.asDraft
    ? { ...(intake as Record<string, unknown>), status: 'draft', approvedBy: undefined, approvedAt: undefined }
    : intake;
  await service.publish(definition, NOW);
  return { service, answers, patientId: patient.id };
}

describe('QuestionnairesService.state', () => {
  it('does not serve a draft unless allowed (CLAUDE.md §7)', async () => {
    const { service, patientId } = await setup({ allowDraft: false, asDraft: true });
    await expect(service.state(patientId, 'intake', NOW)).rejects.toThrow(NotFoundError);
  });

  it('serves the approved version without the development flag', async () => {
    const { service, patientId } = await setup({ allowDraft: false });
    expect((await service.state(patientId, 'intake', NOW)).version).toMatchObject({ version: 10, status: 'approved' });
  });

  it('serves the draft in development, marked as draft', async () => {
    const { service, patientId } = await setup({ asDraft: true });
    const s = await service.state(patientId, 'intake', NOW);
    expect(s.version).toMatchObject({ key: 'intake', version: 10, status: 'draft' });
    expect(s.answers).toEqual({});
    expect(s.progress.complete).toBe(false);
  });

  it('fills system fields from the patient record (age at "now")', async () => {
    const { service, patientId } = await setup();
    const s = await service.state(patientId, 'intake', NOW);
    expect(s.known).toMatchObject({ 'core.sex': { value: 'female' }, 'core.age': { value: 56 } });
  });

  it('a fresh lab is known (not asked); a stale one is asked again', async () => {
    const { service, patientId } = await setup({
      labs: [
        { type: 'creatinine', takenAt: '2026-11-20' },
        { type: 'potassium', takenAt: '2026-01-10' }, // older than 3 months
      ],
    });
    const s = await service.state(patientId, 'intake', NOW);
    expect(Object.keys(s.known)).toContain('lab.creatinine');
    expect(Object.keys(s.known)).not.toContain('lab.potassium');
  });

  it('404 for an unknown questionnaire key', async () => {
    const { service, patientId } = await setup();
    await expect(service.state(patientId, 'nope', NOW)).rejects.toThrow(NotFoundError);
  });
});

describe('QuestionnairesService.save', () => {
  it('saves answers and returns the new progress and profiles', async () => {
    const { service, patientId } = await setup();
    const { version } = await service.state(patientId, 'intake', NOW);
    const s = await service.save(
      patientId,
      'intake',
      { versionId: version.id, answers: { 'core.has_diabetes': { value: false }, 'dx.conditions': { value: ['ckd', 'stones'] } } },
      USER,
      NOW,
    );
    expect(s.answers['dx.conditions']).toEqual({ value: ['ckd', 'stones'] });
    expect(s.progress.profiles).toEqual(['ckd', 'stones']);
  });

  it('is insert only: a change is a new record, an unchanged answer is not stored again', async () => {
    const { service, answers, patientId } = await setup();
    const { version } = await service.state(patientId, 'intake', NOW);
    const save = (weight: number) =>
      service.save(patientId, 'intake', { versionId: version.id, answers: { 'core.weight': { value: weight } } }, USER, NOW);
    await save(70);
    await save(70);
    const s = await save(72);
    expect(answers.rows).toHaveLength(2);
    expect(s.answers['core.weight']).toEqual({ value: 72 });
  });

  it('rejects invalid answers per field (400 with errors)', async () => {
    const { service, patientId } = await setup();
    const { version } = await service.state(patientId, 'intake', NOW);
    const attempt = service.save(
      patientId,
      'intake',
      {
        versionId: version.id,
        answers: {
          'dx.conditions': { value: ['none', 'ckd'] },
          'core.sex': { value: 'male' },
          'lab.creatinine': { value: 1.2 },
          nope: { value: 1 },
        },
      },
      USER,
      NOW,
    );
    await expect(attempt).rejects.toThrow(InvalidAnswersError);
    const error = await attempt.catch((e: unknown) => e);
    expect(error instanceof DomainError && error.errors?.map((p) => p.field)).toEqual([
      'dx.conditions',
      'core.sex',
      'lab.creatinine',
      'nope',
    ]);
  });

  it('accepts "Bilmirəm" for a lab field (the value itself goes through the labs module)', async () => {
    const { service, patientId } = await setup();
    const { version } = await service.state(patientId, 'intake', NOW);
    const s = await service.save(patientId, 'intake', { versionId: version.id, answers: { 'lab.proteinuria': { unknown: true } } }, USER, NOW);
    expect(s.answers['lab.proteinuria']).toEqual({ unknown: true });
  });

  it('409 when the client answers an older version', async () => {
    const { service, patientId } = await setup();
    const attempt = service.save(
      patientId,
      'intake',
      { versionId: '22222222-2222-4222-8222-222222222222', answers: { 'core.weight': { value: 70 } } },
      USER,
      NOW,
    );
    await expect(attempt).rejects.toThrow(QuestionnaireVersionChangedError);
  });
});
