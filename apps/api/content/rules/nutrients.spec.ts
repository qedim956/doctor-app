import { readFileSync } from 'node:fs';
import { computeNutrientTargets, labSignal, type NutrientContext, nutrientRulesetSchema } from '@clinic/domain';

// Daily nutrient targets with the real, owner-approved ruleset (nutrients v1, 2026-12-03).

const ruleset = nutrientRulesetSchema.parse(JSON.parse(readFileSync(new URL('./nutrients.v1.json', import.meta.url), 'utf8')));

const ctx = (over: Partial<NutrientContext>): NutrientContext => ({
  profiles: [],
  stops: [],
  diagnosesAnswered: true,
  heightCm: 170,
  weightKg: 70,
  dryWeightKg: null,
  activity: 'moderate',
  labs: { potassium: 'unknown', phosphorus: 'unknown' },
  prescriptions: { potassium: null, phosphorus: null },
  ...over,
});
const target = (r: ReturnType<typeof computeNutrientTargets>, n: string) => r.targets.find((t) => t.nutrient === n);

describe('nutrient targets v1 (approved by Dr. Leyla Elmarlı Babayeva)', () => {
  it('is approved and parses', () => {
    expect(ruleset).toMatchObject({ status: 'approved', approvedBy: 'Dr. Leyla Elmarlı Babayeva' });
  });

  it('CKD (BMI 24.2, moderate activity): protein 0.8 g/kg × 70 = 56 g, energy 30 × 70 = 2100 kcal, sodium < 2000 mg', () => {
    const r = computeNutrientTargets(ruleset, ctx({ profiles: ['ckd'] }));
    expect(r.weight).toEqual({ kg: 70, kind: 'actual', label: 'faktiki çəki' });
    expect(target(r, 'protein')).toMatchObject({ status: 'ready', min: 56, max: 56 });
    expect(target(r, 'energy')).toMatchObject({ status: 'ready', min: 2100 });
    expect(target(r, 'sodium')).toMatchObject({ max: 2000 });
  });

  it('overweight: weight at BMI 25 is used (170 cm → 72.3 kg), not the actual 90 kg', () => {
    const r = computeNutrientTargets(ruleset, ctx({ profiles: ['ckd'], weightKg: 90, activity: 'low' }));
    expect(r.weight).toMatchObject({ kg: 72.3, kind: 'ideal_bmi' });
    expect(target(r, 'protein')).toMatchObject({ min: 58 }); // 0.8 × 72.3
    expect(target(r, 'energy')).toMatchObject({ min: 1808 }); // 25 × 72.3
  });

  it('hemodialysis: dry weight, protein 1.0–1.2 g/kg; no energy rule; diabetes does not switch to the DKD rule', () => {
    const r = computeNutrientTargets(ruleset, ctx({ profiles: ['diabetes', 'hemodialysis', 'dkd'], dryWeightKg: 65 }));
    expect(r.weight).toMatchObject({ kg: 65, kind: 'dry' });
    expect(target(r, 'protein')).toMatchObject({ status: 'ready', min: 65, max: 78, ruleIds: ['protein.hemodialysis'] });
    expect(target(r, 'energy')).toBeUndefined();
    expect(target(r, 'carbohydrate')).toMatchObject({ status: 'info' });
  });

  it('hemodialysis without a dry weight → protein incomplete (never a guess)', () => {
    const r = computeNutrientTargets(ruleset, ctx({ profiles: ['hemodialysis'] }));
    expect(target(r, 'protein')).toMatchObject({ status: 'incomplete_data', min: null });
  });

  it('CKD + hemodialysis selected together → different protein rules → the doctor decides', () => {
    const r = computeNutrientTargets(ruleset, ctx({ profiles: ['ckd', 'hemodialysis'], dryWeightKg: 65 }));
    expect(target(r, 'protein')).toMatchObject({ status: 'requires_clinician_review', min: null });
  });

  it('stones: animal protein 0.8–1.0 g/kg, calcium 1000–1200 mg; no K/P rule', () => {
    const r = computeNutrientTargets(ruleset, ctx({ profiles: ['stones'] }));
    expect(target(r, 'animal_protein')).toMatchObject({ min: 56, max: 70 });
    expect(target(r, 'calcium')).toMatchObject({ min: 1000, max: 1200 });
    expect(target(r, 'potassium')).toBeUndefined();
  });

  it('transplant: no protein number (no source yet)', () => {
    const r = computeNutrientTargets(ruleset, ctx({ profiles: ['transplant'] }));
    expect(target(r, 'protein')).toBeUndefined();
    expect(target(r, 'potassium')).toBeDefined();
  });

  it('potassium: high lab → doctor; prescription wins; normal → no limit; nothing → incomplete', () => {
    const k = (over: Partial<NutrientContext>) => target(computeNutrientTargets(ruleset, ctx({ profiles: ['ckd'], ...over })), 'potassium');
    expect(k({ labs: { potassium: 'high', phosphorus: 'unknown' } })).toMatchObject({ status: 'requires_clinician_review', max: null });
    expect(k({ labs: { potassium: 'high', phosphorus: 'unknown' }, prescriptions: { potassium: 2000, phosphorus: null } })).toMatchObject({ status: 'prescribed', max: 2000 });
    expect(k({ labs: { potassium: 'not_high', phosphorus: 'unknown' } })).toMatchObject({ status: 'no_limit' });
    expect(k({})).toMatchObject({ status: 'incomplete_data' });
  });

  it('labSignal: reference range from the report or the approximate answer', () => {
    expect(labSignal({ value: 5.6, referenceHigh: 5.1 }, null)).toBe('high');
    expect(labSignal({ value: 4.5, referenceHigh: 5.1 }, null)).toBe('not_high');
    expect(labSignal({ value: 5.6, referenceHigh: null }, null)).toBe('unknown');
    expect(labSignal(null, 'told_high')).toBe('high');
    expect(labSignal(null, 'told_normal')).toBe('not_high');
    expect(labSignal(null, null)).toBe('unknown');
  });

  it('a questionnaire stop or unanswered diagnoses → no targets', () => {
    expect(computeNutrientTargets(ruleset, ctx({ stops: [{ status: 'out_of_scope' }] })).status).toBe('out_of_scope');
    expect(computeNutrientTargets(ruleset, ctx({ diagnosesAnswered: false })).status).toBe('incomplete_data');
  });
});
