import { ConflictError, ForbiddenError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { InMemoryConsentRepository, loadConsentDocuments } from '../infrastructure/consent.repositories.js';
import { ConsentsService } from './consents.service.js';

const NOW = new Date('2026-12-19T10:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);

async function setup() {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Test', birthDate: new Date('1960-03-10'), sex: 'male' });
  const repo = new InMemoryConsentRepository();
  const docs = loadConsentDocuments();
  return { service: new ConsentsService(repo, docs, patients), repo, docs, patientId: patient.id };
}

describe('patient consents (CLAUDE.md §15 patient_consents, §19)', () => {
  it('content: health data is required, AI processing voluntary; texts in az/ru/en; legal review pending (draft)', () => {
    const docs = loadConsentDocuments();
    expect(docs.status).toBe('draft');
    expect(docs.documents.map((d) => [d.kind, d.required])).toEqual([
      ['health_data', true],
      ['ai_processing', false],
    ]);
  });

  it('nothing decided → the required consent is missing; texts in the caller language', async () => {
    const { service, patientId } = await setup();
    const s = await service.status(patientId, 'ru');
    expect(s.missingRequired).toBe(true);
    expect(s.documents[0]).toMatchObject({ kind: 'health_data', granted: false, decidedAt: null });
    expect(s.documents[0]!.title).toMatch(/здоровье/);
  });

  it('grant, then withdraw AI processing: insert only, the newest decision counts', async () => {
    const { service, repo, patientId } = await setup();
    await service.decide(patientId, USER, { kind: 'health_data', version: 1, granted: true }, 'az', NOW);
    await service.decide(patientId, USER, { kind: 'ai_processing', version: 1, granted: true }, 'az', later(1));
    expect(await service.hasGranted(patientId, 'ai_processing')).toBe(true);
    const s = await service.decide(patientId, USER, { kind: 'ai_processing', version: 1, granted: false }, 'az', later(2));
    expect(s.missingRequired).toBe(false);
    expect(await service.hasGranted(patientId, 'ai_processing')).toBe(false);
    await expect(service.require(patientId, 'ai_processing')).rejects.toMatchObject({ code: 'consent_required' });
    expect(repo.rows).toHaveLength(3);
  });

  it('an outdated text version is refused; the required consent cannot be withdrawn in the app', async () => {
    const { service, patientId } = await setup();
    await expect(service.decide(patientId, USER, { kind: 'ai_processing', version: 2, granted: true }, 'az', NOW)).rejects.toBeInstanceOf(ConflictError);
    await expect(service.decide(patientId, USER, { kind: 'health_data', version: 1, granted: false }, 'az', NOW)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('a consent to an earlier text no longer counts', async () => {
    const { service, repo, patientId } = await setup();
    repo.rows.push({ id: 'x', patientId, kind: 'ai_processing', documentVersion: 0, granted: true, userId: USER, createdAt: NOW });
    expect(await service.hasGranted(patientId, 'ai_processing')).toBe(false);
  });
});
