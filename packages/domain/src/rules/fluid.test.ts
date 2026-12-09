import { describe, expect, it } from 'vitest';
import { aboveTargetWeightAlert, type FluidResolution, idwgAlert, intakeTarget, remindToDrink, ufRate, ufRateAlert } from './fluid.js';

// Pure monitoring helpers. Scenario tests with the real reference: apps/api/content/rules/nutrition-guidelines.spec.ts

describe('ufRate (UKKA_HD rationale)', () => {
  it('weight gain (ml) / session hours / target weight (kg)', () => {
    // 2.8 kg over 4 h at 70 kg → 2800 / 4 / 70 = 10
    expect(ufRate(2.8, 240, 70)).toBe(10);
    expect(ufRate(3.5, 240, 70)).toBe(12.5);
  });

  it('missing duration, weight gain or target weight gives null, never a guess', () => {
    expect(ufRate(null, 240, 70)).toBeNull();
    expect(ufRate(2.8, null, 70)).toBeNull();
    expect(ufRate(2.8, 240, null)).toBeNull();
    expect(ufRate(2.8, 0, 70)).toBeNull();
  });

  it('alert strictly above the threshold', () => {
    expect(ufRateAlert(10, 10)).toBe(false);
    expect(ufRateAlert(10.1, 10)).toBe(true);
    expect(ufRateAlert(null, 10)).toBe(false);
  });
});

describe('idwgAlert', () => {
  it('at or above the % of target weight', () => {
    expect(idwgAlert(4, 4)).toBe(true);
    expect(idwgAlert(3.9, 4)).toBe(false);
    expect(idwgAlert(null, 4)).toBe(false);
  });
});

describe('aboveTargetWeightAlert', () => {
  const s = (post: number) => ({ postWeightKg: post, dryWeightKg: 70 });
  it('is not evaluated while "sustained" is undefined', () => {
    expect(aboveTargetWeightAlert([s(73), s(73), s(73)], 2, null)).toBeNull();
  });
  it('needs every one of the last N sessions above target + X kg', () => {
    expect(aboveTargetWeightAlert([s(71), s(72.5), s(72.4)], 2, 2)).toBe(true);
    expect(aboveTargetWeightAlert([s(72.5), s(72)], 2, 2)).toBe(false);
    expect(aboveTargetWeightAlert([s(73)], 2, 2)).toBe(false);
  });
});

describe('intakeTarget / remindToDrink', () => {
  it('monitoring (hemodialysis without a prescription) has no number and no "drink" reminder', () => {
    const r: FluidResolution = {
      status: 'monitoring',
      reason: 'prescription_only',
      note: 'x',
      source: {
        ruleId: 'r',
        sourceId: 'UKKA_HD',
        guideline: 'g',
        version: 'v',
        year: 2019,
        section: 's',
        statement: 's',
        evidenceGrade: null,
        category: 'physician_threshold',
        approval: 'approved',
      },
    };
    expect(intakeTarget(r)).toBeNull();
    expect(remindToDrink(r)).toBe(false);
  });

  it("the clinician's prescription is the tracked number", () => {
    const r: FluidResolution = {
      status: 'prescribed',
      prescription: { kind: 'maximum', ml: 1000, prescribedBy: 'd', prescribedAt: '2026-12-01T00:00:00Z' },
      recommendations: [],
      conflict: false,
    };
    expect(intakeTarget(r)).toEqual({ kind: 'maximum', ml: 1000 });
    expect(remindToDrink(r)).toBe(false);
  });
});
