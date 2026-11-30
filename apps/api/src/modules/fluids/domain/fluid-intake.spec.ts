import { DEFAULT_TIME_ZONE, FUTURE_TOLERANCE_MS, localDateOf } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';
import { FluidIntake, FutureConsumedAtError } from './fluid-intake.js';

const PATIENT_ID = '737a2711-a82e-4414-ae6c-abfcc1f95d44';
const NOW = new Date('2026-11-30T10:00:00.000Z');
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);

describe('FluidIntake.create', () => {
  it('uses server now when consumedAt is omitted', () => {
    const intake = FluidIntake.create({ patientId: PATIENT_ID, amountMl: 250 }, NOW);
    const s = intake.toSnapshot();
    expect(s.consumedAt).toEqual(NOW);
    expect(s.createdAt).toEqual(NOW);
    expect(s.amountMl).toBe(250);
    expect(s.patientId).toBe(PATIENT_ID);
    expect(s.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('keeps a past consumedAt unchanged', () => {
    const past = at(-3 * 60 * 60 * 1000);
    const intake = FluidIntake.create({ patientId: PATIENT_ID, amountMl: 200, consumedAt: past }, NOW);
    expect(intake.consumedAt).toEqual(past);
  });

  it('accepts consumedAt inside the tolerance and does NOT clamp it', () => {
    const slightlyAhead = at(FUTURE_TOLERANCE_MS - 1000);
    const intake = FluidIntake.create(
      { patientId: PATIENT_ID, amountMl: 200, consumedAt: slightlyAhead },
      NOW,
    );
    expect(intake.consumedAt).toEqual(slightlyAhead);
  });

  it('accepts consumedAt exactly at now + tolerance', () => {
    expect(() =>
      FluidIntake.create(
        { patientId: PATIENT_ID, amountMl: 200, consumedAt: at(FUTURE_TOLERANCE_MS) },
        NOW,
      ),
    ).not.toThrow();
  });

  it('rejects consumedAt beyond the tolerance with FutureConsumedAtError', () => {
    const create = () =>
      FluidIntake.create(
        { patientId: PATIENT_ID, amountMl: 200, consumedAt: at(FUTURE_TOLERANCE_MS + 1) },
        NOW,
      );
    expect(create).toThrow(FutureConsumedAtError);
    expect(create).toThrow(DomainError); // → 400 via DomainErrorFilter
  });

  it('rejects an invalid consumedAt date', () => {
    expect(() =>
      FluidIntake.create(
        { patientId: PATIENT_ID, amountMl: 200, consumedAt: new Date('nope') },
        NOW,
      ),
    ).toThrow(DomainError);
  });

  it.each([0, -1, 2001, 99.5, Number.NaN])('rejects amount %s', (amountMl) => {
    expect(() => FluidIntake.create({ patientId: PATIENT_ID, amountMl }, NOW)).toThrow(DomainError);
  });

  // Handoff §7 edge case: at 23:59 Baku a phone sends 00:02 (3 min ahead, inside tolerance).
  // It is accepted as-is and therefore counts toward TOMORROW's total. This is intended.
  it('23:59 Baku + consumedAt 00:02 is accepted and belongs to the next day', () => {
    const now = new Date('2026-11-30T19:59:00.000Z'); // 23:59 in Baku
    const consumedAt = new Date('2026-11-30T20:02:00.000Z'); // 00:02 next day in Baku

    const intake = FluidIntake.create({ patientId: PATIENT_ID, amountMl: 150, consumedAt }, now);

    expect(intake.consumedAt).toEqual(consumedAt);
    expect(localDateOf(now, DEFAULT_TIME_ZONE)).toBe('2026-11-30');
    expect(localDateOf(intake.consumedAt, DEFAULT_TIME_ZONE)).toBe('2026-12-01');
  });
});

describe('FluidIntake.restore', () => {
  it('round-trips a snapshot without validation', () => {
    const original = FluidIntake.create({ patientId: PATIENT_ID, amountMl: 300 }, NOW);
    const restored = FluidIntake.restore(original.toSnapshot());
    expect(restored.toSnapshot()).toEqual(original.toSnapshot());
  });
});
