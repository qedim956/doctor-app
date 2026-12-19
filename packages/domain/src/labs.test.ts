import { describe, it, expect } from 'vitest';
import { LAB_TYPES, LAB_UNITS, toCanonical } from './labs.js';

describe('toCanonical', () => {
  // 1. Düzgün çevrilmələr: hər sətir bir test
  it.each([
    { type: 'creatinine', value: 1, unit: 'mg/dL', expected: 88.4 },
    { type: 'creatinine', value: 150, unit: 'umol/L', expected: 150 },
    { type: 'albumin', value: 3.8, unit: 'g/dL', expected: 38 },
    { type: 'albumin', value: 38, unit: 'g/L', expected: 38 },
    { type: 'phosphorus', value: 3.1, unit: 'mg/dL', expected: 1.001 },
    { type: 'potassium', value: 4.9, unit: 'mmol/L', expected: 4.9 },
    // Reference pairs from standard conversion tables
    { type: 'urea', value: 30, unit: 'mg/dL', expected: 4.995 },
    { type: 'calcium', value: 10, unit: 'mg/dL', expected: 2.495 },
    { type: 'fasting_glucose', value: 100, unit: 'mg/dL', expected: 5.551 },
    { type: 'fasting_glucose', value: 126, unit: 'mg/dL', expected: 6.994 },
    { type: 'hemoglobin', value: 12.5, unit: 'g/dL', expected: 125 },
    { type: 'uric_acid', value: 6, unit: 'mg/dL', expected: 356.88 },
    { type: 'uacr', value: 3, unit: 'mg/mmol', expected: 26.52 },
    { type: 'pcr', value: 300, unit: 'mg/mmol', expected: 2652 },
    { type: 'pcr', value: 3.5, unit: 'g/g', expected: 3500 },
    { type: 'total_cholesterol', value: 200, unit: 'mg/dL', expected: 5.172 },
    { type: 'triglycerides', value: 500, unit: 'mg/dL', expected: 5.645 },
    { type: 'pth', value: 10, unit: 'pmol/L', expected: 94.25 },
    { type: 'sodium', value: 140, unit: 'mEq/L', expected: 140 },
    { type: 'bicarbonate', value: 22, unit: 'mEq/L', expected: 22 },
    { type: 'hba1c', value: 7.1, unit: '%', expected: 7.1 },
  ] as const)('$type: $value $unit → $expected', ({ type, value, unit, expected }) => {
    expect(toCanonical(type, value, unit)).toBeCloseTo(expected, 3);
  });

  // 2. Qəbul olunmayan vahid
  it('rejects a unit that is not allowed for the lab type', () => {
    expect(() => toCanonical('potassium', 4.9, 'mg/dL')).toThrow(RangeError);
  });

  it('HbA1c in mmol/mol is not accepted yet (needs an affine formula, not a factor)', () => {
    expect(() => toCanonical('hba1c', 53, 'mmol/mol')).toThrow(RangeError);
  });

  it('rejects an unknown unit', () => {
    expect(() => toCanonical('creatinine', 1, 'kg')).toThrow(RangeError);
  });

  // 3. Səhv dəyərlər
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid value %s', (value) => {
    expect(() => toCanonical('creatinine', value, 'mg/dL')).toThrow(RangeError);
  });
});

// 4. Cədvəlin özünün sağlamlığı
describe('LAB_UNITS', () => {
  it.each(LAB_TYPES)('%s: canonical unit has factor 1', (type) => {
    const { canonical, factors } = LAB_UNITS[type];
    expect(factors[canonical]).toBe(1);
  });
});