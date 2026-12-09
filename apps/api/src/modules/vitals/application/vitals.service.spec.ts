import { describe, expect, it } from 'vitest';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { InMemoryVitalsRepository } from '../infrastructure/vitals.repositories.js';
import { VitalsService } from './vitals.service.js';

const NOW = new Date('2026-12-09T08:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';

async function setup() {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Test', birthDate: new Date('1960-03-10'), sex: 'male' });
  return { service: new VitalsService(new InMemoryVitalsRepository(), patients), patientId: patient.id };
}

describe('VitalsService', () => {
  it('blood pressure: newest measurement first, pulse unknown stays null', async () => {
    const { service, patientId } = await setup();
    await service.addBloodPressure(patientId, { systolic: 130, diastolic: 85, measuredAt: '2026-12-08T07:00:00.000Z' }, USER, NOW);
    await service.addBloodPressure(patientId, { systolic: 120, diastolic: 80, pulse: 70, measuredAt: '2026-12-09T07:00:00.000Z' }, USER, NOW);
    const list = await service.bloodPressure(patientId);
    expect(list.map((r) => [r.systolic, r.diastolic, r.pulse])).toEqual([
      [120, 80, 70],
      [130, 85, null],
    ]);
  });

  it('glucose keeps the unit it was entered in (no silent conversion)', async () => {
    const { service, patientId } = await setup();
    await service.addGlucose(patientId, { value: 110, unit: 'mg/dL', context: 'fasting', measuredAt: '2026-12-09T06:00:00.000Z' }, USER, NOW);
    const [r] = await service.glucose(patientId);
    expect(r).toMatchObject({ value: 110, unit: 'mg/dL', context: 'fasting' });
  });

  it('rejects a measurement in the future (beyond clock skew)', async () => {
    const { service, patientId } = await setup();
    await expect(service.addBloodPressure(patientId, { systolic: 120, diastolic: 80, measuredAt: '2026-12-09T09:00:00.000Z' }, USER, NOW)).rejects.toThrow('gələcəkdə');
    await expect(service.addBloodPressure(patientId, { systolic: 120, diastolic: 80, measuredAt: '2026-12-09T08:03:00.000Z' }, USER, NOW)).resolves.toBeTruthy();
  });
});
