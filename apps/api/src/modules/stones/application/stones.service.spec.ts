import { describe, expect, it } from 'vitest';
import { loadNutritionGuidelines } from '../../../common/clinical-rules/guidelines.loader.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { InMemoryStoneRepository } from '../infrastructure/stones.repositories.js';
import { StonesService } from './stones.service.js';

// 2026-12-14 12:00 in Baku.
const NOW = new Date('2026-12-14T08:00:00.000Z');
const DOCTOR = '11111111-1111-4111-8111-111111111111';

async function setup(sex: 'male' | 'female' = 'female') {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({ fullName: 'Test', birthDate: new Date('1970-01-01'), sex });
  return { service: new StonesService(new InMemoryStoneRepository(), loadNutritionGuidelines(), patients), patientId: patient.id };
}

describe('StonesService (24-h urine panel, EAU 2025 Table 4.2)', () => {
  it('suggests findings from the latest panel by sex; suggestions never run rules', async () => {
    const { service, patientId } = await setup('female');
    const s = await service.addPanel(patientId, { collectedOn: '2026-12-10', calciumMmol: 6.1, oxalateMmol: 0.4, uricAcidMmol: 4.5, citrateMmol: 1.8 }, DOCTOR, NOW);
    expect(s.suggestions.map((x) => x.finding)).toEqual(['hypercalciuria', 'hyperuricosuria', 'hypocitraturia']);
    expect(s.confirmed).toEqual([]);
    expect(await service.confirmedFindings(patientId)).toEqual([]);
  });

  it('male limits differ (uric acid > 5.0, citrate < 1.7)', async () => {
    const { service, patientId } = await setup('male');
    const s = await service.addPanel(patientId, { collectedOn: '2026-12-10', uricAcidMmol: 4.5, citrateMmol: 1.8 }, DOCTOR, NOW);
    expect(s.suggestions).toEqual([]);
  });

  it('the doctor confirms and later removes a finding; the newest record is current', async () => {
    const { service, patientId } = await setup();
    await service.addPanel(patientId, { collectedOn: '2026-12-10', oxalateMmol: 0.7 }, DOCTOR, NOW);
    let s = await service.setFinding(patientId, { finding: 'hyperoxaluria', present: true }, DOCTOR, NOW);
    expect(s.confirmed).toEqual(['hyperoxaluria']);
    expect(s.suggestions).toEqual([]);
    s = await service.setFinding(patientId, { finding: 'hyperoxaluria', present: false }, DOCTOR, new Date(NOW.getTime() + 1000));
    expect(s.confirmed).toEqual([]);
    expect(s.suggestions.map((x) => x.finding)).toEqual(['hyperoxaluria']);
  });

  it('a condition without a panel (enteric hyperoxaluria) is set by the doctor', async () => {
    const { service, patientId } = await setup();
    await service.setFinding(patientId, { finding: 'enteric_hyperoxaluria', present: true }, DOCTOR, NOW);
    expect(await service.confirmedFindings(patientId)).toEqual(['enteric_hyperoxaluria']);
  });

  it('rejects an empty panel and a future date', async () => {
    const { service, patientId } = await setup();
    await expect(service.addPanel(patientId, { collectedOn: '2026-12-10' }, DOCTOR, NOW)).rejects.toThrow();
    await expect(service.addPanel(patientId, { collectedOn: '2026-12-15', volumeMl: 2000 }, DOCTOR, NOW)).rejects.toThrow('@measured_on_future');
  });
});
