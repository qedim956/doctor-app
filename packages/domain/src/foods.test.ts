import { describe, expect, it } from 'vitest';
import { scaleNutrients } from './foods.js';

describe('scaleNutrients (CLAUDE.md §9)', () => {
  it('scales per-100 g values to the portion', () => {
    const r = scaleNutrients({ potassium_mg: 425, protein_g: 2.05 }, 150);
    expect(r.potassium_mg).toBeCloseTo(637.5);
    expect(r.protein_g).toBeCloseTo(3.075);
  });

  it('keeps unknown values unknown (never 0)', () => {
    const r = scaleNutrients({ potassium_mg: 425, sugar_g: null }, 100);
    expect(r.sugar_g).toBeNull();
    expect(r.oxalate_mg).toBeNull();
  });

  it('rejects a negative or invalid amount', () => {
    expect(() => scaleNutrients({}, -1)).toThrow(RangeError);
    expect(() => scaleNutrients({}, Number.NaN)).toThrow(RangeError);
  });
});
