import { readFileSync } from 'node:fs';
import { addMonths, assessDiary, assessmentsDue, createAssessmentSchema, type DiaryDayInput, monitoringRulesSchema, type PlanValues, type Population, pewSignals } from '@clinic/domain';

// Monitoring rules (monitoring v2) with the real file.

const m = monitoringRulesSchema.parse(JSON.parse(readFileSync(new URL('./monitoring.v2.json', import.meta.url), 'utf8')));
const HD: Population = { profiles: ['hemodialysis'], ckdStage: null };
const CKD4: Population = { profiles: ['ckd'], ckdStage: 'g4' };

const totals = (protein: number | null, energy: number): PlanValues => ({
  energy_kcal: energy,
  protein_g: protein,
  carbohydrate_g: 200,
  fat_g: 60,
  sodium_mg: 1800,
  potassium_mg: 2000,
  phosphorus_mg: 800,
  calcium_mg: 500,
  animal_protein_g: 20,
});
const day = (date: string, protein: number | null = 70, energy = 2100): DiaryDayInput => ({ date, entries: 3, totals: totals(protein, energy) });

describe('monitoring v2: registry', () => {
  it('approved by the clinical owner: intake (2026-12-13), BMI and weight loss (2026-12-14); the albumin message stays off', () => {
    expect(m.status).toBe('approved');
    expect(m.pewSignals.bmi.governance.approval).toBe('approved');
    expect(m.pewSignals.intake.governance.approval).toBe('approved');
    expect(m.pewSignals.weightLoss.governance.approval).toBe('approved');
    expect(m.pewSignals.albuminBelowLabRange.governance.approval).toBe('requires_approval');
  });
});

describe('3-day food record (KDOQI 2020)', () => {
  const run = (days: DiaryDayInput[], dialysisDates: string[], population: Population = HD, weightKg: number | null = 70) =>
    assessDiary(m, { population, days, dialysisDates: new Set(dialysisDates), weightKg, allowUnapproved: false });

  it('hemodialysis: needs both a dialysis and a non-dialysis day, shown separately', () => {
    const r = run([day('2026-12-01', 84), day('2026-12-02', 56), day('2026-12-03', 70)], ['2026-12-01', '2026-12-03']);
    expect(r).toMatchObject({ status: 'complete', loggedDays: 3, split: true });
    if (r.status !== 'complete') throw new Error('x');
    expect(r.groups.map((g) => [g.kind, g.dates.length, g.average.protein_g, g.perKg.proteinG])).toEqual([
      ['dialysis', 2, 77, 1.1],
      ['non_dialysis', 1, 56, 0.8],
    ]);
  });

  it('three dialysis days only → incomplete, the non-dialysis day is missing', () => {
    const r = run([day('2026-12-01'), day('2026-12-03'), day('2026-12-05')], ['2026-12-01', '2026-12-03', '2026-12-05']);
    expect(r).toMatchObject({ status: 'incomplete', missing: { days: 0, dialysisDay: false, nonDialysisDay: true } });
  });

  it('days without entries do not count; an unknown value stays unknown in the mean', () => {
    const r = run([day('2026-12-01', null), { date: '2026-12-02', entries: 0, totals: totals(0, 0) }], [], CKD4);
    expect(r).toMatchObject({ status: 'incomplete', split: false, loggedDays: 1, missing: { days: 2 } });
    if (r.status !== 'incomplete') throw new Error('x');
    expect(r.groups[0]?.average.protein_g).toBeNull();
    expect(r.groups[0]?.perKg.proteinG).toBeNull();
  });

  it('not for CKD G1–2 or kidney stones alone', () => {
    expect(run([], [], { profiles: ['ckd'], ckdStage: 'g2' })).toEqual({ status: 'not_applicable' });
    expect(run([], [], { profiles: ['stones'], ckdStage: null })).toEqual({ status: 'not_applicable' });
  });
});

describe('assessment reminders', () => {
  const due = (population: Population, records: Parameters<typeof assessmentsDue>[1]['records'], today = '2026-12-05') =>
    assessmentsDue(m, { population, records, today, allowUnapproved: false });

  it('hemodialysis: fluid assessment monthly, quarterly when the last one marked the patient stable; screening every 6 months', () => {
    expect(due(HD, [{ kind: 'fluid_assessment', assessedOn: '2026-11-10', stable: false }]).map((d) => [d.kind, d.dueOn, d.overdue])).toEqual([
      ['fluid_assessment', '2026-12-10', false],
      ['nutrition_screening', null, true],
    ]);
    expect(due(HD, [{ kind: 'fluid_assessment', assessedOn: '2026-11-10', stable: true }])[0]).toMatchObject({ dueOn: '2027-02-10', intervalMonths: 3 });
  });

  it('CKD G4: only nutrition screening; the latest record counts', () => {
    const r = due(CKD4, [
      { kind: 'nutrition_screening', assessedOn: '2026-01-05', stable: null },
      { kind: 'nutrition_screening', assessedOn: '2026-06-05', stable: null },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'nutrition_screening', lastOn: '2026-06-05', dueOn: '2026-12-05', overdue: true });
  });

  it('addMonths clamps to the end of the month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });
});

describe('SGA is recorded, never computed', () => {
  it('a rating is required for SGA and refused for other kinds', () => {
    expect(createAssessmentSchema.safeParse({ kind: 'sga', assessedOn: '2026-12-05' }).success).toBe(false);
    expect(createAssessmentSchema.safeParse({ kind: 'sga', assessedOn: '2026-12-05', sgaRating: 'B' }).success).toBe(true);
    expect(createAssessmentSchema.safeParse({ kind: 'nutrition_screening', assessedOn: '2026-12-05', sgaRating: 'A' }).success).toBe(false);
    expect(createAssessmentSchema.safeParse({ kind: 'fluid_assessment', assessedOn: '2026-12-05', stable: true }).success).toBe(true);
  });
});

describe('PEW signals ("talk to your dietitian", no diagnosis)', () => {
  const diary = (allowUnapproved: boolean, protein = 40) =>
    assessDiary(m, { population: HD, days: [day('2026-12-01', protein), day('2026-12-02', protein), day('2026-12-03', protein)], dialysisDates: new Set(['2026-12-01']), weightKg: 70, allowUnapproved });

  it('approved rules: BMI < 23 and diary intake; the albumin message (rejected) does not run', () => {
    const r = pewSignals(m, { population: HD, albumin: { value: 32, referenceLow: 35 }, bmi: 20, diary: diary(false), weights: [], today: '2026-12-05', allowUnapproved: false });
    expect(r).toMatchObject({ status: 'evaluated', message: 'Qidalanmanızı dietoloqunuzla müzakirə edin.' });
    if (r.status !== 'evaluated') throw new Error('x');
    expect(r.signals.map((s) => s.kind)).toEqual(['bmi_low', 'protein_intake_low']);
  });

  it('normal intake and a low albumin: no signal, no message', () => {
    const r = pewSignals(m, { population: HD, albumin: { value: 32, referenceLow: 35 }, bmi: null, diary: diary(false, 80), weights: [], today: '2026-12-05', allowUnapproved: false });
    expect(r).toMatchObject({ status: 'evaluated', signals: [], message: null });
  });

  it('with the pending criteria allowed (draft mode): BMI and diary intake per kg', () => {
    const r = pewSignals(m, { population: HD, albumin: null, bmi: 22, diary: diary(true), weights: [], today: '2026-12-05', allowUnapproved: true });
    if (r.status !== 'evaluated') throw new Error('x');
    expect(r.signals.map((s) => s.kind)).toEqual(['bmi_low', 'protein_intake_low']);
  });

  it('weight loss (approved 2026-12-14): > 5 % in 3 months or > 10 % in 6 months', () => {
    const w = (measuredOn: string, weightKg: number) => ({ measuredOn, weightKg });
    const base = { population: HD, albumin: null, bmi: null, diary: { status: 'not_applicable' as const }, today: '2026-12-05' };
    const approvedOnly = pewSignals(m, { ...base, weights: [w('2026-10-01', 70), w('2026-12-01', 65)], allowUnapproved: false });
    if (approvedOnly.status !== 'evaluated') throw new Error('x');
    expect(approvedOnly.signals.map((s) => s.kind)).toEqual(['weight_loss']);

    const draft = (weights: Array<{ measuredOn: string; weightKg: number }>) => {
      const r = pewSignals(m, { ...base, weights, allowUnapproved: true });
      if (r.status !== 'evaluated') throw new Error('x');
      return r;
    };
    // 70 → 66 within 3 months = 5.7 %
    expect(draft([w('2026-10-01', 70), w('2026-12-01', 66)]).signals.map((s) => s.kind)).toEqual(['weight_loss']);
    // exactly 5 % is not "more than"
    expect(draft([w('2026-10-01', 70), w('2026-12-01', 66.5)]).signals).toEqual([]);
    // 8 % over 5 months: under 10 % in 6 months, and the 3-month window has a single point
    expect(draft([w('2026-07-10', 75), w('2026-12-01', 69)]).signals).toEqual([]);
    // a single measurement: not evaluated, never assumed stable
    expect(draft([w('2026-12-01', 66)]).notEvaluated).toContain('weight_loss');
  });

  it('not for kidney stones alone', () => {
    expect(pewSignals(m, { population: { profiles: ['stones'], ckdStage: null }, albumin: null, bmi: null, diary: { status: 'not_applicable' }, weights: [], today: '2026-12-05', allowUnapproved: false })).toEqual({ status: 'not_applicable' });
  });
});
