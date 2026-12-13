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
});
