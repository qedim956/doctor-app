import { DomainError } from '../../../common/errors.js';
import { LabResult } from './lab-result.js';

const PATIENT_ID = '737a2711-a82e-4414-ae6c-abfcc1f95d44';
const NOW = new Date('2026-11-30T10:00:00.000Z'); // 14:00 on 30 Nov in Baku

const create = (takenAt: string, now = NOW) =>
  LabResult.create(
    { patientId: PATIENT_ID, type: 'creatinine', value: 1.2, unit: 'mg/dL', takenAt: new Date(takenAt) },
    now,
  );

describe('LabResult.create: takenAt (plan §12: old labs are flagged, not rejected)', () => {
  it.each(['2026-11-30', '2026-10-15', '2026-08-30', '2025-01-10'])('accepts %s', (takenAt) => {
    expect(() => create(takenAt)).not.toThrow();
  });

  it('rejects a future date', () => {
    expect(() => create('2026-12-01')).toThrow(/gələcəkdə/);
  });

  it('accepts the Baku "today" right after local midnight (UTC is still yesterday)', () => {
    const now = new Date('2026-11-30T21:00:00.000Z'); // 01:00 on 1 Dec in Baku
    expect(() => create('2026-12-01', now)).not.toThrow();
  });

  it('rejects an invalid date', () => {
    expect(() => create('nope')).toThrow(DomainError);
  });
});

describe('LabResult.toView: stale flag is derived at read time', () => {
  it.each([
    ['2026-11-30', false],
    ['2026-08-30', false], // exactly 3 months: still fresh
    ['2026-08-29', true],
    ['2025-01-10', true],
  ])('%s → stale %s', (takenAt, stale) => {
    expect(create(takenAt).toView(NOW).stale).toBe(stale);
  });

  it('the same record becomes stale as time passes (nothing stored)', () => {
    const lab = create('2026-11-30');
    expect(lab.toView(NOW).stale).toBe(false);
    expect(lab.toView(new Date('2027-03-15T10:00:00Z')).stale).toBe(true);
  });
});
