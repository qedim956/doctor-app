import { describe, expect, it } from 'vitest';
import { bmiCategory, calcBmi } from './bmi.js';

describe('BMI', () => {
  it('kg / m²', () => {
    expect(calcBmi(80, 170)).toBeCloseTo(27.68, 2);
  });

  it.each([
    [17.9, 'underweight'],
    [18.5, 'normal'],
    [24.9, 'normal'],
    [25, 'overweight'],
    [29.9, 'overweight'],
    [30, 'obesity_1'],
    [35, 'obesity_2'],
    [40, 'obesity_3'],
  ])('WHO class of %s → %s (lower bounds inclusive)', (bmi, key) => {
    expect(bmiCategory(bmi).key).toBe(key);
  });
});
