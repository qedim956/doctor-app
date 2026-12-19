import { describe, expect, it } from 'vitest';
import type { Governance } from './guidelines.js';
import { type LabReminderRules, type LabRemindersInput, labReminders, stageOfEgfr } from './lab-reminders.js';

// Synthetic rules: the real content (monitoring.v3.json) is tested in apps/api/content/rules/monitoring.spec.ts.
// Here the BP and weight-gain numbers are filled in only to test the arithmetic; they are not clinical values.

const g = (id: string, approval: Governance['approval'] = 'approved'): Governance => ({
  id,
  category: 'physician_threshold',
  source: 'KDIGO_KTR_2009',
  section: 'test',
  evidenceGrade: null,
  note: 'test',
  populations: ['test'],
  exclusions: [],
  approver: 'nephrologist',
  approval,
});
const sources = { KDIGO_KTR_2009: { title: 't', citation: 'c', year: 2009, version: '2009' } };

const rules = (over: Partial<LabReminderRules> = {}): LabReminderRules => ({
  governance: g('tx2'),
  profiles: ['transplant'],
  excludeProfiles: ['hemodialysis'],
  gfrCategories: { governance: g('tx2.gfr'), minEgfr: { g1: 90, g2: 60, g3a: 45, g3b: 30, g4: 15, g5: 0 } },
  schedules: [],
  labSignals: [],
  bloodPressure: { governance: g('tx2.bp'), systolicAtLeast: 130, diastolicAtLeast: 80, minReadings: 3, days: 7 },
  weightGain: { governance: g('tx2.wg'), kg: 2, days: 3 },
  ...over,
});
const input = (over: Partial<LabRemindersInput> = {}): LabRemindersInput => ({
  profiles: ['transplant'],
  transplantDate: '2026-01-01',
  phase: 'stable',
  stage: 'g2',
  labDates: {},
  freshValues: {},
  bloodPressure: [],
  weights: [],
  today: '2026-12-19',
  allowUnapproved: false,
  ...over,
});
const signals = (r: LabReminderRules, over: Partial<LabRemindersInput>) => {
  const out = labReminders(r, sources, input(over));
  return out.status === 'evaluated' ? out.signals.map((s) => s.kind) : out.status;
};
const bp = (on: string, systolic: number, diastolic = 70) => ({ on, systolic, diastolic });

describe('stageOfEgfr', () => {
  it('maps an eGFR to the stage by the lowest eGFR of each stage; null stays null', () => {
    const r = rules();
    expect(stageOfEgfr(r, 95)).toBe('g1');
    expect(stageOfEgfr(r, 60)).toBe('g2');
    expect(stageOfEgfr(r, 44.9)).toBe('g3b');
    expect(stageOfEgfr(r, 14)).toBe('g5');
    expect(stageOfEgfr(r, null)).toBeNull();
  });
});

describe('home blood pressure signal', () => {
  it('mean of the readings in the window at or above the limit (systolic or diastolic)', () => {
    const r = rules();
    expect(signals(r, { bloodPressure: [bp('2026-12-17', 140), bp('2026-12-18', 130), bp('2026-12-19', 120)] })).toEqual(['blood_pressure_high']);
    expect(signals(r, { bloodPressure: [bp('2026-12-17', 120, 85), bp('2026-12-18', 120, 80), bp('2026-12-19', 120, 78)] })).toEqual(['blood_pressure_high']);
    expect(signals(r, { bloodPressure: [bp('2026-12-17', 125), bp('2026-12-18', 130), bp('2026-12-19', 129)] })).toEqual([]);
  });

  it('too few readings in the window → no signal; readings older than the window do not count', () => {
    const r = rules();
    expect(signals(r, { bloodPressure: [bp('2026-12-18', 170), bp('2026-12-19', 170)] })).toEqual([]);
    // 2026-12-12 is 7 days back: outside a 7-day window
    expect(signals(r, { bloodPressure: [bp('2026-12-12', 170), bp('2026-12-18', 170), bp('2026-12-19', 170)] })).toEqual([]);
  });

  it('numbers not decided or rule awaiting approval → never runs', () => {
    const many = Array.from({ length: 10 }, () => bp('2026-12-19', 180, 110));
    expect(signals(rules({ bloodPressure: { governance: g('tx2.bp'), systolicAtLeast: 130, diastolicAtLeast: 80, minReadings: null, days: null } }), { bloodPressure: many })).toEqual([]);
    expect(signals(rules({ bloodPressure: { governance: g('tx2.bp', 'requires_approval'), systolicAtLeast: 130, diastolicAtLeast: 80, minReadings: 3, days: 7 } }), { bloodPressure: many })).toEqual([]);
  });
});

describe('rapid weight gain signal', () => {
  it('oldest vs newest weight in the window, gain at or above the limit', () => {
    const r = rules();
    expect(signals(r, { weights: [{ on: '2026-12-19', kg: 72 }, { on: '2026-12-16', kg: 70 }] })).toEqual(['weight_gain_fast']);
    expect(signals(r, { weights: [{ on: '2026-12-16', kg: 70 }, { on: '2026-12-19', kg: 71.9 }] })).toEqual([]);
    // 2026-12-15 is 4 days back: outside a 3-day window
    expect(signals(r, { weights: [{ on: '2026-12-15', kg: 68 }, { on: '2026-12-19', kg: 71 }] })).toEqual([]);
    expect(signals(r, { weights: [{ on: '2026-12-19', kg: 90 }] })).toEqual([]);
  });

  it('weight loss is not a gain', () => {
    expect(signals(rules(), { weights: [{ on: '2026-12-17', kg: 75 }, { on: '2026-12-19', kg: 70 }] })).toEqual([]);
  });

  it('numbers not decided → never runs', () => {
    const r = rules({ weightGain: { governance: g('tx2.wg'), kg: null, days: null } });
    expect(signals(r, { weights: [{ on: '2026-12-17', kg: 60 }, { on: '2026-12-19', kg: 80 }] })).toEqual([]);
  });
});
