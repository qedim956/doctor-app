import { describe, expect, it } from 'vitest';
import { convertGlucose, createBloodPressureSchema, createGlucoseSchema, createUrinePhSchema } from './vitals.js';

const AT = '2026-12-09T08:30:00.000Z';

describe('createBloodPressureSchema', () => {
  it('accepts 120/80 with an optional pulse', () => {
    expect(createBloodPressureSchema.safeParse({ systolic: 120, diastolic: 80, measuredAt: AT }).success).toBe(true);
    expect(createBloodPressureSchema.safeParse({ systolic: 120, diastolic: 80, pulse: 72, measuredAt: AT }).success).toBe(true);
  });
  it('rejects swapped values, decimals and typos outside the technical bounds', () => {
    expect(createBloodPressureSchema.safeParse({ systolic: 80, diastolic: 120, measuredAt: AT }).success).toBe(false);
    expect(createBloodPressureSchema.safeParse({ systolic: 120.5, diastolic: 80, measuredAt: AT }).success).toBe(false);
    expect(createBloodPressureSchema.safeParse({ systolic: 1200, diastolic: 80, measuredAt: AT }).success).toBe(false);
  });
});

describe('createGlucoseSchema', () => {
  it('bounds depend on the unit', () => {
    expect(createGlucoseSchema.safeParse({ value: 5.6, unit: 'mmol/L', context: 'fasting', measuredAt: AT }).success).toBe(true);
    expect(createGlucoseSchema.safeParse({ value: 101, unit: 'mg/dL', context: 'fasting', measuredAt: AT }).success).toBe(true);
    expect(createGlucoseSchema.safeParse({ value: 101, unit: 'mmol/L', context: 'fasting', measuredAt: AT }).success).toBe(false);
    expect(createGlucoseSchema.safeParse({ value: 5.6, unit: 'mg/dL', context: 'fasting', measuredAt: AT }).success).toBe(false);
  });
  it('needs a known context', () => {
    expect(createGlucoseSchema.safeParse({ value: 5.6, unit: 'mmol/L', context: 'lunch', measuredAt: AT }).success).toBe(false);
  });
});

describe('convertGlucose', () => {
  it('converts with 18.016 mg/dL per mmol/L', () => {
    expect(convertGlucose(5.5, 'mmol/L', 'mg/dL')).toBe(99);
    expect(convertGlucose(180, 'mg/dL', 'mmol/L')).toBe(10);
    expect(convertGlucose(7.2, 'mmol/L', 'mmol/L')).toBe(7.2);
  });
});

describe('createUrinePhSchema (home strip, owner 2026-12-20)', () => {
  it('accepts strip values with one decimal inside the technical bounds', () => {
    for (const value of [4.5, 6, 6.5, 7.2, 9]) expect(createUrinePhSchema.safeParse({ value, measuredAt: AT }).success).toBe(true);
    for (const value of [4.4, 9.1, 6.25, 14]) expect(createUrinePhSchema.safeParse({ value, measuredAt: AT }).success).toBe(false);
  });
});
