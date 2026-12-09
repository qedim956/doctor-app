import { LAB_FRESHNESS_MONTHS } from '@clinic/domain';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { LabResult } from '../domain/lab-result.js';
import type { LabResultRepository } from '../domain/lab-result.repository.js';
import { InMemoryLabResultRepository } from '../infrastructure/in-memory-lab-result.repository.js';
import { DomainError, NotFoundError } from '../../../common/errors.js';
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
  const repo: LabResultRepository = new InMemoryLabResultRepository([creatinine]);
  return { service: makeService(repo, patients, windows), patientId: patient.id, creatinineId: creatinine.id };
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
    const { service, patientId } = await setup({ ...LAB_FRESHNESS_MONTHS, creatinine: null });
    const later = new Date('2030-01-01T10:00:00Z');
    expect((await service.list(patientId, later)).items[0]).toMatchObject({ freshness: 'unknown' });
    const s = await service.summary(patientId, { role: 'doctor' }, later);
    expect(s.latest[0]).toMatchObject({ freshness: 'unknown' });
    expect(s.egfr).toMatchObject({ inputFreshness: 'unknown' });
  });

  it('with a window, list, summary and eGFR input become stale as time passes', async () => {
    const windows = { ...LAB_FRESHNESS_MONTHS, creatinine: 3, potassium: null, phosphorus: null, albumin: null }; // test value, not clinical
    const { service, patientId } = await setup(windows); // creatinine taken 2026-11-20
    expect((await service.list(patientId, NOW)).items[0]).toMatchObject({ freshness: 'fresh' });
    const later = new Date('2027-03-01T10:00:00Z');
    expect((await service.list(patientId, later)).items[0]).toMatchObject({ freshness: 'stale' });
    const s = await service.summary(patientId, { role: 'doctor' }, later);
    expect(s.latest[0]).toMatchObject({ freshness: 'stale' });
    expect(s.egfr).toMatchObject({ inputFreshness: 'stale' });
  });
});

describe('LabsService: source and verification (CLAUDE.md §6)', () => {
  const PATIENT_USER = '33333333-3333-4333-8333-333333333333';
  const DOCTOR = '44444444-4444-4444-8444-444444444444';
  const input = { type: 'potassium' as const, value: 4.5, unit: 'mmol/L', takenAt: new Date('2026-11-28') };

  it('a patient entry is manual_entry and unverified; the reference range is kept', async () => {
    const { service, patientId } = await setup();
    const lab = await service.add(patientId, { ...input, referenceLow: 3.5, referenceHigh: 5.1 }, { userId: PATIENT_USER, role: 'patient' }, NOW);
    expect(lab).toMatchObject({
      source: 'manual_entry',
      enteredBy: PATIENT_USER,
      verificationStatus: 'unverified',
      verifiedBy: null,
      referenceLow: 3.5,
      referenceHigh: 5.1,
    });
  });

  it('a doctor entry is clinician_entry and verified by that doctor', async () => {
    const { service, patientId } = await setup();
    const lab = await service.add(patientId, input, { userId: DOCTOR, role: 'doctor' }, NOW);
    expect(lab).toMatchObject({ source: 'clinician_entry', verificationStatus: 'verified', verifiedBy: DOCTOR, verifiedAt: NOW });
    expect((await service.list(patientId, NOW)).items.find((l) => l.id === lab.id)).toMatchObject({ verificationStatus: 'verified' });
  });

  it('a doctor verifies a patient entry; verifying again changes nothing', async () => {
    const { service, patientId } = await setup();
    const lab = await service.add(patientId, input, { userId: PATIENT_USER, role: 'patient' }, NOW);
    const later = new Date('2026-11-30T12:00:00Z');
    expect(await service.verify(patientId, lab.id, DOCTOR, later)).toMatchObject({ verificationStatus: 'verified', verifiedAt: later });
    const again = await service.verify(patientId, lab.id, 'someone-else', new Date('2026-12-01T00:00:00Z'));
    expect(again).toMatchObject({ verifiedBy: DOCTOR, verifiedAt: later });
  });

  it('404 when the result belongs to another patient', async () => {
    const a = await setup();
    const b = await setup();
    await expect(a.service.verify(b.patientId, a.creatinineId, DOCTOR, NOW)).rejects.toThrow(NotFoundError);
  });

  it('rejects a reference range with low > high', async () => {
    const { service, patientId } = await setup();
    await expect(
      service.add(patientId, { ...input, referenceLow: 5, referenceHigh: 3 }, { userId: PATIENT_USER, role: 'patient' }, NOW),
    ).rejects.toThrow(DomainError);
  });
});
