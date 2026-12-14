import { describe, expect, it } from 'vitest';
import { choiceFor, foodChoices } from './food-choice.js';
import type { Governance } from './guidelines.js';

const gov = (id: string, approval: Governance['approval'] = 'approved'): Governance => ({
  id, category: 'conditional', source: 'KDOQI2020', section: 's', evidenceGrade: null, note: 'n', populations: ['p'], exclusions: [], approver: 'nephrologist', approval,
});
const g = {
  foodChoice: [
    { governance: gov('k.hd'), profiles: ['hemodialysis'], when: 'always' as const, exclude: ['banana'], avoid: ['potato'] },
    { governance: gov('k.high'), profiles: ['ckd'], when: 'potassium_high' as const, exclude: ['potato'], avoid: [] },
    { governance: gov('pending', 'requires_approval'), profiles: ['hemodialysis'], when: 'always' as const, exclude: ['bread'], avoid: [] },
  ],
};

describe('foodChoices (CLAUDE.md §7)', () => {
  it('applies rules by profile and potassium; pending rules never run for patients', () => {
    const c = foodChoices(g, { profiles: ['hemodialysis'], potassiumHigh: false, allowUnapproved: false });
    expect(c.ruleIds).toEqual(['k.hd']);
    expect([...c.exclude.keys()]).toEqual(['banana']);
    expect(foodChoices(g, { profiles: ['ckd'], potassiumHigh: false, allowUnapproved: false }).ruleIds).toEqual([]);
    expect(foodChoices(g, { profiles: ['ckd'], potassiumHigh: true, allowUnapproved: false }).ruleIds).toEqual(['k.high']);
    expect(foodChoices(g, { profiles: ['hemodialysis'], potassiumHigh: false, allowUnapproved: true }).exclude.has('bread')).toBe(true);
  });

  it('a recipe takes its strictest ingredient', () => {
    const c = foodChoices(g, { profiles: ['hemodialysis'], potassiumHigh: false, allowUnapproved: false });
    expect(choiceFor({ foodKeys: ['rice', 'potato'] }, c)).toEqual({ action: 'avoid', ruleIds: ['k.hd'] });
    expect(choiceFor({ foodKeys: ['potato', 'banana'] }, c)).toEqual({ action: 'exclude', ruleIds: ['k.hd'] });
    expect(choiceFor({ foodKeys: ['rice'] }, c)).toBeNull();
  });

  it('diabetes list: excluded until a fresh HbA1c is below the threshold, then avoided (owner decision 2026-12-13)', () => {
    const d = {
      foodChoice: [
        { governance: gov('dm'), profiles: ['diabetes'], when: 'hba1c_not_below' as const, hba1cPercent: 6.5, exclude: ['rice'], avoid: [] },
        { governance: gov('dm.relieved'), profiles: ['diabetes'], when: 'hba1c_below' as const, hba1cPercent: 6.5, exclude: [], avoid: ['rice'] },
      ],
    };
    const at = (hba1cPercent: number | null) => foodChoices(d, { profiles: ['diabetes'], potassiumHigh: false, hba1cPercent, allowUnapproved: false });
    expect(at(null).exclude.has('rice')).toBe(true); // missing or stale never relieves
    expect(at(6.5).exclude.has('rice')).toBe(true);
    expect(at(6.4).exclude.has('rice')).toBe(false);
    expect(at(6.4).avoid.has('rice')).toBe(true);
  });

  it('stone-type rules apply only to that stone type', () => {
    const d = { foodChoice: [{ governance: gov('ox'), profiles: ['stones'], when: 'always' as const, stoneTypes: ['calcium_oxalate'], exclude: [], avoid: ['spinach'] }] };
    const of = (stoneType: string | null) => foodChoices(d, { profiles: ['stones'], potassiumHigh: false, stoneType, allowUnapproved: false }).avoid.has('spinach');
    expect(of('calcium_oxalate')).toBe(true);
    expect(of('uric_acid')).toBe(false);
    expect(of(null)).toBe(false);
  });
});
