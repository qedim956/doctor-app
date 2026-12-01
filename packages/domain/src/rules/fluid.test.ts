import { describe, expect, it } from 'vitest';
import { type FluidRuleset, fluidRulesetSchema, resolveFluidTarget } from './fluid.js';

// Test values only (not clinical): the real ruleset lives in apps/api/content/rules.
const source = { guideline: 'Test guideline', version: '1', section: 'x', statement: 'test' };
const ruleset: FluidRuleset = fluidRulesetSchema.parse({
  key: 'fluid',
  version: 1,
  status: 'draft',
  neutralProfiles: ['diabetes'],
  rules: [
    { id: 'fluid.stones', profiles: ['stones'], kind: 'minimum', valueMl: 1111, source },
    { id: 'fluid.hd', profiles: ['hemodialysis'], kind: 'maximum', valueMl: 222, source },
  ],
});

const resolve = (profiles: string[], extra: Partial<Parameters<typeof resolveFluidTarget>[1]> = {}) =>
  resolveFluidTarget(ruleset, { profiles, stops: [], diagnosesAnswered: true, ...extra });

describe('resolveFluidTarget (CLAUDE.md §7)', () => {
  it('one profile with a rule → ready, with the rule and its source', () => {
    expect(resolve(['stones'])).toEqual({
      status: 'ready',
      target: { kind: 'minimum', ml: 1111, ruleId: 'fluid.stones', source },
      relevantProfiles: ['stones'],
    });
  });

  it('a neutral profile does not change the target', () => {
    expect(resolve(['diabetes', 'stones']).target?.ruleId).toBe('fluid.stones');
  });

  it('only neutral profiles → no_rule', () => {
    expect(resolve(['diabetes']).status).toBe('no_rule');
  });

  it('a profile without a rule → no_rule (nothing invented)', () => {
    expect(resolve(['ckd'])).toMatchObject({ status: 'no_rule', target: null });
  });

  it('two relevant profiles without a combined rule → requires_clinician_review, never a mix', () => {
    expect(resolve(['hemodialysis', 'stones'])).toMatchObject({ status: 'requires_clinician_review', target: null });
    expect(resolve(['ckd', 'stones']).status).toBe('requires_clinician_review');
  });

  it('a questionnaire stop wins and unanswered diagnoses mean incomplete_data', () => {
    expect(resolve(['stones'], { stops: [{ status: 'out_of_scope' }] }).status).toBe('out_of_scope');
    expect(resolve([], { diagnosesAnswered: false }).status).toBe('incomplete_data');
  });

  it('the ruleset schema refuses two rules for the same profile set and unapproved "approved"', () => {
    const dup = { ...ruleset, rules: [...ruleset.rules, { ...ruleset.rules[0], id: 'fluid.other' }] };
    expect(fluidRulesetSchema.safeParse(dup).success).toBe(false);
    expect(fluidRulesetSchema.safeParse({ ...ruleset, status: 'approved' }).success).toBe(false);
  });
});
