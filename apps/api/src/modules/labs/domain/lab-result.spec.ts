import { LAB_FRESHNESS_MONTHS } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';
import { LabResult } from './lab-result.js';

const PATIENT_ID = '737a2711-a82e-4414-ae6c-abfcc1f95d44';
const NOW = new Date('2026-11-30T10:00:00.000Z'); // 14:00 on 30 Nov in Baku

const create = (takenAt: string, now = NOW) =>
  LabResult.create(
    { patientId: PATIENT_ID, type: 'creatinine', value: 1.2, unit: 'mg/dL', takenAt: new Date(takenAt) },
    now,
  );

describe('LabResult.create: takenAt (CLAUDE.md §6: old labs are flagged, not rejected)', () => {
  it.each(['2026-11-30', '2026-10-15', '2026-08-30', '2025-01-10'])('accepts %s', (takenAt) => {
    expect(() => create(takenAt)).not.toThrow();
  });

  it('rejects a future date', () => {
    expect(() => create('2026-12-01')).toThrow('@lab_date_future');
  });

  it('accepts the Baku "today" right after local midnight (UTC is still yesterday)', () => {
    const now = new Date('2026-11-30T21:00:00.000Z'); // 01:00 on 1 Dec in Baku
    expect(() => create('2026-12-01', now)).not.toThrow();
  });

  it('rejects an invalid date', () => {
    expect(() => create('nope')).toThrow(DomainError);
  });
});

describe('LabResult.toView: freshness is derived at read time', () => {
  const WINDOWS = { ...LAB_FRESHNESS_MONTHS, creatinine: 3, potassium: null, phosphorus: null, albumin: null }; // test value, not clinical

  it('uses the approved 3-month window by default (K3)', () => {
    expect(create('2026-08-30').toView(NOW).freshness).toBe('fresh');
    expect(create('2026-08-29').toView(NOW).freshness).toBe('stale');
  });

  it('is unknown for a type without a window', () => {
    const noWindow = { ...LAB_FRESHNESS_MONTHS, creatinine: null };
    expect(create('2025-01-10').toView(NOW, noWindow).freshness).toBe('unknown');
  });

  it.each([
    ['2026-11-30', 'fresh'],
    ['2026-08-30', 'fresh'], // exactly 3 months: still fresh
    ['2026-08-29', 'stale'],
    ['2025-01-10', 'stale'],
  ])('%s → %s', (takenAt, freshness) => {
    expect(create(takenAt).toView(NOW, WINDOWS).freshness).toBe(freshness);
  });

  it('the same record becomes stale as time passes (nothing stored)', () => {
    const lab = create('2026-11-30');
    expect(lab.toView(NOW, WINDOWS).freshness).toBe('fresh');
    expect(lab.toView(new Date('2027-03-15T10:00:00Z'), WINDOWS).freshness).toBe('stale');
  });
});
