import { describe, expect, it } from 'vitest';
import {
  type FluidRuleset,
  fluidRulesetSchema,
  idwgAlert,
  intakeTarget,
  recommendFluid,
  remindToDrink,
  resolveFluid,
} from './fluid.js';

// Test values only (not clinical): the real ruleset lives in apps/api/content/rules.
const source = { guideline: 'Test', version: '1', section: 'x', statement: 'test' };
const ruleset: FluidRuleset = fluidRulesetSchema.parse({
  key: 'fluid',
  version: 1,
  status: 'draft',
  neutralProfiles: ['diabetes'],
  urineFreshnessMonths: 3,
  rules: [
    { id: 'stones.urine', profile: 'stones', parameter: 'urine_volume', kind: 'minimum', value: { type: 'fixed', ml: 2000, upperMl: 2500 }, source },
    { id: 'hd.allowance', profile: 'hemodialysis', parameter: 'fluid_intake', kind: 'maximum', value: { type: 'residual_urine_plus', addMl: 500 }, source },
    { id: 'x.min_intake', profile: 'x', parameter: 'fluid_intake', kind: 'minimum', value: { type: 'fixed', ml: 1500 }, source },
    { id: 'y.min_intake', profile: 'y', parameter: 'fluid_intake', kind: 'minimum', value: { type: 'fixed', ml: 1800 }, source },
    { id: 'z.max_intake', profile: 'z', parameter: 'fluid_intake', kind: 'maximum', value: { type: 'fixed', ml: 1200 }, source },
  ],
  idwg: { alertPercent: 4, source },
});

function run(profiles: string[], opts: { urine?: number | null; prescription?: Parameters<typeof resolveFluid>[0]['prescription'] } = {}) {
  const { recommendations, missing } = recommendFluid(ruleset, { profiles, residualUrineMl: opts.urine ?? null });
  return resolveFluid({ stops: [], diagnosesAnswered: true, recommendations, missing, prescription: opts.prescription ?? null });
}

describe('FluidRecommendationEngine + FluidConflictResolver (owner rules, 2026-12-02)', () => {
  it('HD allowance = measured 24-h urine + 500 mL (0 mL urine → 500)', () => {
    const r = run(['hemodialysis'], { urine: 300 });
    expect(r).toMatchObject({ status: 'guideline', recommendations: [{ ml: 800, basis: '300 ml sidik + 500 ml', kind: 'maximum' }] });
    expect(intakeTarget(r)).toEqual({ kind: 'maximum', ml: 800 });
    expect(intakeTarget(run(['hemodialysis'], { urine: 0 }))).toEqual({ kind: 'maximum', ml: 500 });
  });

  it('HD without a (fresh) urine measurement → incomplete_data, never "0 mL urine"', () => {
    expect(run(['hemodialysis'])).toMatchObject({ status: 'incomplete_data', missing: [{ input: 'residual_urine' }] });
  });

  it('stones → a URINE volume target, not an intake norm; no intake number to track', () => {
    const r = run(['stones']);
    expect(r).toMatchObject({ status: 'guideline', recommendations: [{ parameter: 'urine_volume', ml: 2000, upperMl: 2500 }] });
    expect(intakeTarget(r)).toBeNull();
    expect(remindToDrink(r)).toBe(true);
  });

  it('minimum vs maximum (stones + HD) → conflict for the doctor, no automatic number', () => {
    const r = run(['stones', 'hemodialysis'], { urine: 500 });
    expect(r).toMatchObject({ status: 'requires_clinician_review', reason: 'min_max_conflict' });
    expect(intakeTarget(r)).toBeNull();
    expect(remindToDrink(r)).toBe(false);
  });

  it('two minimums of the same parameter → the higher; two maximums → the lower; never averaged', () => {
    expect(run(['x', 'y'])).toMatchObject({ status: 'guideline', recommendations: [{ ruleId: 'y.min_intake', ml: 1800 }] });
    expect(intakeTarget(run(['z', 'hemodialysis'], { urine: 1000 }))).toEqual({ kind: 'maximum', ml: 1200 });
  });

  it('a profile without a rule adds nothing; neutral profiles are ignored', () => {
    expect(run(['ckd']).status).toBe('no_rule');
    expect(run(['diabetes', 'stones'])).toMatchObject({ status: 'guideline', recommendations: [{ ruleId: 'stones.urine' }] });
  });

  it("the doctor's prescription wins over everything, and a conflict is still flagged for the doctor", () => {
    const prescription = { kind: 'maximum' as const, ml: 900, prescribedBy: 'd1', prescribedAt: '2026-12-02' };
    const r = run(['stones', 'hemodialysis'], { urine: 500, prescription });
    expect(r).toMatchObject({ status: 'prescribed', conflict: true });
    expect(intakeTarget(r)).toEqual({ kind: 'maximum', ml: 900 });
    expect(remindToDrink(r)).toBe(false);
  });

  it('a questionnaire stop or unanswered diagnoses stop the calculation', () => {
    expect(resolveFluid({ stops: [{ status: 'out_of_scope' }], diagnosesAnswered: true, recommendations: [], missing: [], prescription: null }).status).toBe('out_of_scope');
    expect(resolveFluid({ stops: [], diagnosesAnswered: false, recommendations: [], missing: [], prescription: null }).status).toBe('incomplete_data');
  });
});

describe('InterdialyticWeightGainMonitor', () => {
  it('alerts at ≥ 4 % of dry weight; unknown is never an alert', () => {
    expect(idwgAlert(4, 4)).toBe(true);
    expect(idwgAlert(3.9, 4)).toBe(false);
    expect(idwgAlert(null, 4)).toBe(false);
  });
});
