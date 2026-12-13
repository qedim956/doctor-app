import { describe, expect, it } from 'vitest';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { InMemoryWeightRepository } from '../infrastructure/weight.repositories.js';
import { WeightsService } from './weights.service.js';

// 2026-12-05 12:00 in Baku.
const NOW = new Date('2026-12-05T08:00:00.000Z');
const USER = '11111111-1111-4111-8111-111111111111';

async function setup() {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Test', birthDate: new Date('1960-03-10'), sex: 'male' });
  return { service: new WeightsService(new InMemoryWeightRepository(), patients), patientId: patient.id };
}

describe('WeightsService', () => {
  it('one weight per day: a later record of the same day is the correction', async () => {
    const { service, patientId } = await setup();
    await service.add(patientId, { weightKg: 72, measuredOn: '2026-12-01' }, USER, NOW);
    await service.add(patientId, { weightKg: 71.5, measuredOn: '2026-12-03' }, USER, NOW);
    await service.add(patientId, { weightKg: 71.2, measuredOn: '2026-12-01' }, USER, new Date(NOW.getTime() + 1000));
    const h = await service.history(patientId);
    expect(h.records.map((r) => [r.measuredOn, r.weightKg])).toEqual([
      ['2026-12-01', 71.2],
      ['2026-12-03', 71.5],
    ]);
    expect(h.latest?.weightKg).toBe(71.5);
  });

  it('no records: latest is null, never 0', async () => {
    const { service, patientId } = await setup();
    expect(await service.history(patientId)).toEqual({ latest: null, records: [] });
  });

  it('rejects a date in the future (Baku day)', async () => {
    const { service, patientId } = await setup();
    await expect(service.add(patientId, { weightKg: 72, measuredOn: '2026-12-06' }, USER, NOW)).rejects.toThrow('@measured_on_future');
  });
});
