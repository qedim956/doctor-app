import { describe, expect, it } from 'vitest';
import { computeIdwg, createUrineOutputSchema, dryWeightOn } from './dialysis.js';

const dry = [
  { weightKg: 70, effectiveFrom: '2026-11-01' },
  { weightKg: 69.5, effectiveFrom: '2026-11-20' },
];

describe('dryWeightOn', () => {
  it('uses the latest dry weight in effect on the date', () => {
    expect(dryWeightOn(dry, '2026-11-19')).toBe(70);
    expect(dryWeightOn(dry, '2026-11-20')).toBe(69.5);
    expect(dryWeightOn(dry, '2026-10-31')).toBeNull();
  });
});

describe('computeIdwg (InterdialyticWeightGainMonitor input)', () => {
  it('pre(this) − post(previous), with the gap and % of dry weight', () => {
    const entries = computeIdwg(
      [
        { sessionDate: '2026-11-23', preWeightKg: 72.0, postWeightKg: 69.6, durationMinutes: 240 },
        { sessionDate: '2026-11-21', preWeightKg: 71.8, postWeightKg: 69.4 },
        { sessionDate: '2026-11-25', preWeightKg: 71.5, postWeightKg: null },
      ],
      dry,
    );
    expect(entries).toEqual([
      { sessionDate: '2026-11-23', previousSessionDate: '2026-11-21', gapDays: 2, idwgKg: 2.6, dryWeightKg: 69.5, percentOfDryWeight: 3.7, durationMinutes: 240, postWeightKg: 69.6 },
      { sessionDate: '2026-11-25', previousSessionDate: '2026-11-23', gapDays: 2, idwgKg: 1.9, dryWeightKg: 69.5, percentOfDryWeight: 2.7, durationMinutes: null, postWeightKg: null },
    ]);
  });

  it('a missing post weight gives null, never 0', () => {
    const [e] = computeIdwg(
      [
        { sessionDate: '2026-11-21', preWeightKg: 71.8, postWeightKg: null },
        { sessionDate: '2026-11-24', preWeightKg: 72.4, postWeightKg: 69.5 },
      ],
      dry,
    );
    expect(e).toMatchObject({ idwgKg: null, percentOfDryWeight: null, gapDays: 3 });
  });

  it('no dry weight → kg is shown, % is null', () => {
    const [e] = computeIdwg(
      [
        { sessionDate: '2026-10-20', preWeightKg: 71, postWeightKg: 69 },
        { sessionDate: '2026-10-22', preWeightKg: 71.2, postWeightKg: 69.1 },
      ],
      dry,
    );
    expect(e).toMatchObject({ idwgKg: 2.2, dryWeightKg: null, percentOfDryWeight: null });
  });
});

describe('createUrineOutputSchema', () => {
  it('0 mL is a valid measurement (anuria); negative is not; period is 24 h', () => {
    expect(createUrineOutputSchema.parse({ volumeMl: 0, measuredOn: '2026-12-01' })).toEqual({
      volumeMl: 0,
      periodHours: 24,
      measuredOn: '2026-12-01',
    });
    expect(createUrineOutputSchema.safeParse({ volumeMl: -1, measuredOn: '2026-12-01' }).success).toBe(false);
  });
});
