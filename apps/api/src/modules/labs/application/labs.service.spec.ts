import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { LabResult } from '../domain/lab-result.js';
import type { LabResultRepository } from '../domain/lab-result.repository.js';
import { LabsService } from './labs.service.js';

const NOW = new Date('2026-11-30T10:00:00.000Z');

async function setup() {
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
  return { service: new LabsService(repo, patients), patientId: patient.id };
}

describe('LabsService.summary: eGFR gate K4 (plan §12, §19)', () => {
  it('a patient gets the latest labs but no eGFR until the gate is approved', async () => {
    const { service, patientId } = await setup();
    const s = await service.summary(patientId, { role: 'patient' });
    expect(s.latest).toHaveLength(1);
    expect(s.egfr).toBeNull();
    expect(s).toMatchObject({ egfrHiddenReason: 'pending_clinical_approval' });
    expect(JSON.stringify(s)).not.toContain('CKD-EPI');
  });

  it('a doctor gets eGFR, marked as not yet approved', async () => {
    const { service, patientId } = await setup();
    const s = await service.summary(patientId, { role: 'doctor' });
    expect(s.egfr).toMatchObject({ formula: 'CKD-EPI 2021' });
    expect(s).toMatchObject({ egfrApproved: false });
  });
});
