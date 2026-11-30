import { describe, expect, it } from 'vitest';
import { createFluidIntakeSchema } from './fluid.schema.js';

describe('createFluidIntakeSchema', () => {
  it('accepts amount without consumedAt ("I just drank")', () => {
    expect(createFluidIntakeSchema.safeParse({ amountMl: 250 }).success).toBe(true);
  });

  it.each(['2026-11-30T10:15:00Z', '2026-11-30T14:15:00+04:00', '2026-11-30T10:15:00.123Z'])(
    'accepts ISO datetime with offset %s',
    (consumedAt) => {
      expect(createFluidIntakeSchema.safeParse({ amountMl: 250, consumedAt }).success).toBe(true);
    },
  );

  it('defaults source to "drink" and accepts "food"', () => {
    expect(createFluidIntakeSchema.parse({ amountMl: 250 }).source).toBe('drink');
    expect(createFluidIntakeSchema.parse({ amountMl: 250, source: 'food' }).source).toBe('food');
    expect(createFluidIntakeSchema.safeParse({ amountMl: 250, source: 'iv' }).success).toBe(false);
  });

  it.each([1, 2000])('accepts boundary amount %i', (amountMl) => {
    expect(createFluidIntakeSchema.safeParse({ amountMl }).success).toBe(true);
  });

  it.each([0, -50, 2001, 250.5, Number.NaN])('rejects amount %s', (amountMl) => {
    expect(createFluidIntakeSchema.safeParse({ amountMl }).success).toBe(false);
  });

  it.each(['2026-11-30', '2026-11-30T10:15:00', 'yesterday'])(
    'rejects consumedAt without a full datetime + offset: %s',
    (consumedAt) => {
      expect(createFluidIntakeSchema.safeParse({ amountMl: 250, consumedAt }).success).toBe(false);
    },
  );
});
