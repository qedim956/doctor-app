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
  weightGain: { governance: g('tx2.wg'), windows: [{ kg: 1, days: 1 }, { kg: 2, days: 3 }], riskAnswers: ['tx.edema', 'tx.urine_decreased'] },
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

describe('rapid weight gain signal (owner 2026-12-20: ≥ 1 kg in 24 h or ≥ 2 kg in 2–3 days)', () => {
  const w = (on: string, kg: number) => ({ on, kg });
  it('≥ 1 kg from yesterday, or ≥ 2 kg within 3 days', () => {
    const r = rules();
    expect(signals(r, { weights: [w('2026-12-18', 70), w('2026-12-19', 71)] })).toEqual(['weight_gain_fast']);
    expect(signals(r, { weights: [w('2026-12-18', 70), w('2026-12-19', 70.9)] })).toEqual([]);
    expect(signals(r, { weights: [w('2026-12-16', 70), w('2026-12-19', 72)] })).toEqual(['weight_gain_fast']);
    expect(signals(r, { weights: [w('2026-12-16', 70), w('2026-12-19', 71.9)] })).toEqual([]);
    // 4 days back: outside both windows
    expect(signals(r, { weights: [w('2026-12-15', 68), w('2026-12-19', 71)] })).toEqual([]);
    expect(signals(r, { weights: [w('2026-12-19', 90)] })).toEqual([]);
  });

  it('an old episode does not stay: the newest weight must be recent', () => {
    expect(signals(rules(), { weights: [w('2026-12-10', 70), w('2026-12-11', 73)] })).toEqual([]);
  });

  it('weight loss is not a gain', () => {
    expect(signals(rules(), { weights: [w('2026-12-17', 75), w('2026-12-19', 70)] })).toEqual([]);
  });

  it('edema, less urine and high home BP are shown as extra risk signs', () => {
    const r = labReminders(rules(), sources, input({ weights: [w('2026-12-18', 70), w('2026-12-19', 71.5)], answers: { 'tx.edema': true, 'tx.urine_decreased': false } }));
    expect(r.status === 'evaluated' && r.signals.find((x) => x.kind === 'weight_gain_fast')?.detail).toEqual({ kg: 1, days: 1, gainKg: 1.5, riskSigns: ['tx.edema'] });
  });

  it('not approved → never runs', () => {
    const r = rules({ weightGain: { governance: g('tx2.wg', 'requires_approval'), windows: [{ kg: 1, days: 1 }], riskAnswers: [] } });
    expect(signals(r, { weights: [w('2026-12-18', 60), w('2026-12-19', 80)] })).toEqual([]);
  });
});
