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
    const list = (await service.bloodPressure(patientId, { limit: 50 })).items;
    expect(list.map((r) => [r.systolic, r.diastolic, r.pulse])).toEqual([
      [120, 80, 70],
      [130, 85, null],
    ]);
  });

  it('glucose keeps the unit it was entered in (no silent conversion)', async () => {
    const { service, patientId } = await setup();
    await service.addGlucose(patientId, { value: 110, unit: 'mg/dL', context: 'fasting', measuredAt: '2026-12-09T06:00:00.000Z' }, USER, NOW);
    const [r] = (await service.glucose(patientId, { limit: 50 })).items;
    expect(r).toMatchObject({ value: 110, unit: 'mg/dL', context: 'fasting' });
  });

  it('pages newest first with a cursor; new records do not shift later pages', async () => {
    const { service, patientId } = await setup();
    for (let d = 1; d <= 5; d++) await service.addBloodPressure(patientId, { systolic: 120 + d, diastolic: 80, measuredAt: `2026-12-0${d}T07:00:00.000Z` }, USER, NOW);
    const p1 = await service.bloodPressure(patientId, { limit: 2 });
    expect(p1.items.map((r) => r.systolic)).toEqual([125, 124]);
    // A newer measurement arrives between pages.
    await service.addBloodPressure(patientId, { systolic: 140, diastolic: 90, measuredAt: '2026-12-09T07:00:00.000Z' }, USER, NOW);
    const p2 = await service.bloodPressure(patientId, { limit: 2, cursor: p1.nextCursor! });
    expect(p2.items.map((r) => r.systolic)).toEqual([123, 122]);
    const p3 = await service.bloodPressure(patientId, { limit: 2, cursor: p2.nextCursor! });
    expect(p3).toMatchObject({ nextCursor: null });
    expect(p3.items.map((r) => r.systolic)).toEqual([121]);
  });

  it('urine pH (owner 2026-12-20): stored as entered, newest first, no thresholds', async () => {
    const { service, patientId } = await setup();
    await service.addUrinePh(patientId, { value: 5.5, measuredAt: '2026-12-08T07:00:00.000Z' }, USER, NOW);
    await service.addUrinePh(patientId, { value: 6.5, measuredAt: '2026-12-09T07:00:00.000Z' }, USER, NOW);
    const list = (await service.urinePh(patientId, { limit: 50 })).items;
    expect(list.map((r) => r.value)).toEqual([6.5, 5.5]);
    expect(Object.keys(list[0]!).sort()).toEqual(['createdAt', 'enteredBy', 'id', 'measuredAt', 'patientId', 'value']);
  });

  it('rejects a measurement in the future (beyond clock skew)', async () => {
    const { service, patientId } = await setup();
    await expect(service.addBloodPressure(patientId, { systolic: 120, diastolic: 80, measuredAt: '2026-12-09T09:00:00.000Z' }, USER, NOW)).rejects.toThrow('@measured_at_future');
    await expect(service.addBloodPressure(patientId, { systolic: 120, diastolic: 80, measuredAt: '2026-12-09T08:03:00.000Z' }, USER, NOW)).resolves.toBeTruthy();
  });
});
