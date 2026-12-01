import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { LabResult } from '../domain/lab-result.js';
import type { LabResultRepository } from '../domain/lab-result.repository.js';
import { LabsService } from './labs.service.js';

const NOW = new Date('2026-11-30T10:00:00.000Z');

const makeService = (
  repo: LabResultRepository,
  patients: PatientsService,
  windows?: ConstructorParameters<typeof LabsService>[2],
) => new LabsService(repo, patients, windows);

async function setup(windows?: Parameters<typeof makeService>[2]) {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' });
  const creatinine = LabResult.create(
    { patientId: patient.id, type: 'creatinine', value: 1.2, unit: 'mg/dL', takenAt: new Date('2026-11-20') },
    NOW,
  );
  const repo: LabResultRepository = {
    save: async () => {},
    listByPatient: async () => [creatinine],
    latestByPatient: async () => [creatinine],
  };
  return { service: makeService(repo, patients, windows), patientId: patient.id };
}

describe('LabsService.summary: eGFR gate K4 (CLAUDE.md §25)', () => {
  it('a patient gets the latest labs but no eGFR until the gate is approved', async () => {
    const { service, patientId } = await setup();
    const s = await service.summary(patientId, { role: 'patient' }, NOW);
    expect(s.latest).toHaveLength(1);
    expect(s.egfr).toBeNull();
    expect(s).toMatchObject({ egfrHiddenReason: 'pending_clinical_approval' });
    expect(JSON.stringify(s)).not.toContain('CKD-EPI');
  });

  it('a doctor gets eGFR, marked as not yet approved', async () => {
    const { service, patientId } = await setup();
    const s = await service.summary(patientId, { role: 'doctor' }, NOW);
    expect(s.egfr).toMatchObject({ formula: 'CKD-EPI 2021' });
    expect(s).toMatchObject({ egfrApproved: false });
  });
});

describe('LabsService: freshness per lab type (CLAUDE.md §6, gate K3)', () => {
  it('is unknown when the type has no window', async () => {
    const { service, patientId } = await setup({ creatinine: null, potassium: 3, phosphorus: 3, albumin: 3 });
    const later = new Date('2030-01-01T10:00:00Z');
    expect((await service.list(patientId, later))[0]).toMatchObject({ freshness: 'unknown' });
    const s = await service.summary(patientId, { role: 'doctor' }, later);
    expect(s.latest[0]).toMatchObject({ freshness: 'unknown' });
    expect(s.egfr).toMatchObject({ inputFreshness: 'unknown' });
  });

  it('with a window, list, summary and eGFR input become stale as time passes', async () => {
    const windows = { creatinine: 3, potassium: null, phosphorus: null, albumin: null }; // test value, not clinical
    const { service, patientId } = await setup(windows); // creatinine taken 2026-11-20
    expect((await service.list(patientId, NOW))[0]).toMatchObject({ freshness: 'fresh' });
    const later = new Date('2027-03-01T10:00:00Z');
    expect((await service.list(patientId, later))[0]).toMatchObject({ freshness: 'stale' });
    const s = await service.summary(patientId, { role: 'doctor' }, later);
    expect(s.latest[0]).toMatchObject({ freshness: 'stale' });
    expect(s.egfr).toMatchObject({ inputFreshness: 'stale' });
  });
});
