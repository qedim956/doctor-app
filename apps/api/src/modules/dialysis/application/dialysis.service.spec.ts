import { DomainError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { InMemoryDialysisRepository } from '../infrastructure/dialysis.repositories.js';
import { DialysisService } from './dialysis.service.js';

const NOW = new Date('2026-12-02T10:00:00.000Z');
const LATER = new Date('2026-12-02T12:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';

async function setup() {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Kamran Əliyev', birthDate: new Date('1960-03-10'), sex: 'male' });
  return { service: new DialysisService(new InMemoryDialysisRepository(), patients), patientId: patient.id };
}

describe('DialysisService', () => {
  it('summary: current dry weight, sessions, IDWG and the latest urine output', async () => {
    const { service, patientId } = await setup();
    await service.addDryWeight(patientId, { weightKg: 70, effectiveFrom: '2026-11-01' }, USER, NOW);
    await service.addSession(patientId, { sessionDate: '2026-11-28', preWeightKg: 72.1, postWeightKg: 69.9 }, USER, NOW);
    await service.addSession(patientId, { sessionDate: '2026-11-30', preWeightKg: 72.6, postWeightKg: 70.1 }, USER, NOW);
    await service.addUrineOutput(patientId, { volumeMl: 300, periodHours: 24, measuredOn: '2026-12-01' }, USER, NOW);
    const s = await service.summary(patientId, NOW);
    expect(s.currentDryWeightKg).toBe(70);
    expect(s.idwg).toEqual([
      { sessionDate: '2026-11-30', previousSessionDate: '2026-11-28', gapDays: 2, idwgKg: 2.7, dryWeightKg: 70, percentOfDryWeight: 3.9, durationMinutes: null, postWeightKg: 70.1 },
    ]);
    expect(s.latestUrineOutput).toMatchObject({ volumeMl: 300, periodHours: 24 });
  });

  it('a later record for the same session date (post weight added) replaces it; nothing is edited', async () => {
    const { service, patientId } = await setup();
    await service.addSession(patientId, { sessionDate: '2026-11-30', preWeightKg: 72.6 }, USER, NOW);
    await service.addSession(patientId, { sessionDate: '2026-11-30', preWeightKg: 72.6, postWeightKg: 70.1 }, USER, LATER);
    const s = await service.summary(patientId, LATER);
    expect(s.sessions).toHaveLength(1);
    expect(s.sessions[0]?.postWeightKg).toBe(70.1);
  });

  it('no urine record means unknown (null), not anuria', async () => {
    const { service, patientId } = await setup();
    expect((await service.summary(patientId, NOW)).latestUrineOutput).toBeNull();
  });

  it('rejects future dates', async () => {
    const { service, patientId } = await setup();
    await expect(
      service.addSession(patientId, { sessionDate: '2026-12-05', preWeightKg: 72 }, USER, NOW),
    ).rejects.toThrow(DomainError);
  });
});
