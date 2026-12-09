import { describe, expect, it } from 'vitest';
import { weightLossPercent } from './rules/monitoring.js';
import { createWeightSchema } from './weights.js';

describe('createWeightSchema', () => {
  it('accepts a weight within the technical bounds and an ISO date', () => {
    expect(createWeightSchema.safeParse({ weightKg: 72.4, measuredOn: '2026-12-05' }).success).toBe(true);
    expect(createWeightSchema.safeParse({ weightKg: 10, measuredOn: '2026-12-05' }).success).toBe(false);
    expect(createWeightSchema.safeParse({ weightKg: 72, measuredOn: '05.12.2026' }).success).toBe(false);
  });
});

describe('weightLossPercent', () => {
  const w = (measuredOn: string, weightKg: number) => ({ measuredOn, weightKg });
  it('oldest vs newest inside the window, in % of the oldest', () => {
    expect(weightLossPercent([w('2026-12-01', 66), w('2026-10-01', 70), w('2026-06-01', 90)], '2026-12-05', 3)).toBe(5.7);
  });
  it('negative for a gain', () => {
    expect(weightLossPercent([w('2026-10-01', 70), w('2026-12-01', 71.4)], '2026-12-05', 3)).toBe(-2);
  });
  it('null with fewer than two days in the window; future records are ignored', () => {
    expect(weightLossPercent([w('2026-12-01', 66)], '2026-12-05', 3)).toBeNull();
    expect(weightLossPercent([w('2026-12-01', 66), w('2026-12-09', 60)], '2026-12-05', 3)).toBeNull();
    expect(weightLossPercent([w('2026-06-01', 80), w('2026-12-01', 66)], '2026-12-05', 3)).toBeNull();
  });
});
