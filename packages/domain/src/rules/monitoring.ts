import { z } from 'zod';
import { labRemindersSchema } from './lab-reminders.js';
import type { PlanValues } from '../meal-plans.js';
import {
  type CkdStage,
  describeRule,
  governanceSchema,
  matchPopulation,
  populationShape,
  type RuleSource,
  ruleRuns,
  SOURCE_IDS,
  sourceSchema,
} from './guidelines.js';
import { msg } from '../text.js';

// Monitoring and assessment rules (CLAUDE.md §7): 3-day food record, assessment reminders, SGA store,
// PEW "talk to your dietitian" signals. The numbers are DATA (apps/api/content/rules/monitoring.v*.json),
// kept apart from nutrition-guidelines so a change here never invalidates generated meal plans.
// Nothing here diagnoses: SGA is recorded by the clinician, never computed; PEW is never named to the patient.

export const ASSESSMENT_KINDS = ['sga', 'fluid_assessment', 'nutrition_screening'] as const;
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number];
export const REMINDER_KINDS = ['fluid_assessment', 'nutrition_screening'] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];
export const SGA_RATINGS = ['A', 'B', 'C'] as const;
export type SgaRating = (typeof SGA_RATINGS)[number];

const isoDate = z.iso.date({ error: msg('date_format') });

/** A clinician's assessment record (insert only). SGA rating is entered, never calculated. */
export const createAssessmentSchema = z
  .strictObject({
    kind: z.enum(ASSESSMENT_KINDS),
    assessedOn: isoDate,
    sgaRating: z.enum(SGA_RATINGS).optional(),
    /** Fluid assessment only: the clinician judged the patient stable (longer interval). */
    stable: z.boolean().optional(),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'sga' && !v.sgaRating) ctx.addIssue({ code: 'custom', path: ['sgaRating'], message: msg('sga_required') });
    if (v.kind !== 'sga' && v.sgaRating) ctx.addIssue({ code: 'custom', path: ['sgaRating'], message: msg('sga_only') });
    if (v.kind !== 'fluid_assessment' && v.stable !== undefined) ctx.addIssue({ code: 'custom', path: ['stable'], message: msg('fluid_assessment_only') });
  });
export type CreateAssessmentInput = z.input<typeof createAssessmentSchema>;
export type ParsedAssessmentInput = z.output<typeof createAssessmentSchema>;

const positive = z.number().positive();

const monitoringObject = z.strictObject({
  key: z.literal('monitoring'),
  version: z.number().int().positive(),
  status: z.enum(['draft', 'approved']),
  approvedBy: z.string().min(1).optional(),
  approvedAt: isoDate.optional(),
  sources: z.partialRecord(z.enum(SOURCE_IDS), sourceSchema),
  diaryAssessment: z.strictObject({
    governance: governanceSchema,
    ...populationShape,
    /** Logged days needed for one assessment. */
    days: z.number().int().min(1).max(14),
    /** Window the logged days are taken from. */
    lookbackDays: z.number().int().min(1).max(31),
    /** Dialysis patients: both dialysis and non-dialysis days are needed and shown separately. */
    splitDialysisDays: z.boolean(),
  }),
  reminders: z.array(
    z.strictObject({
      governance: governanceSchema,
      ...populationShape,
      kind: z.enum(REMINDER_KINDS),
      intervalMonths: z.number().int().min(1).max(24),
      /** Longer interval when the last assessment marked the patient stable; null = no such option. */
      stableIntervalMonths: z.number().int().min(1).max(24).nullable(),
    }),
  ),
  /** Kidney transplant: lab-due reminders and signals (monitoring v3). */
  labReminders: labRemindersSchema.optional(),
  /** Hemodialysis weight signals beside the IDWG alert of the nutrition reference (owner 2026-12-20). */
  hemodialysisWeight: z
    .strictObject({
      /** Interdialytic gain per day (IDWG / days between sessions): early warning. */
      perDay: z.strictObject({ governance: governanceSchema, kgPerDay: z.number().positive() }),
      /** IDWG % of dry weight: stronger warning. */
      idwgSevere: z.strictObject({ governance: governanceSchema, percentOfDryWeight: z.number().positive() }),
    })
    .optional(),
  pewSignals: z.strictObject({
    ...populationShape,
    message: z.string().min(1),
    /** Albumin below the laboratory's own lower limit (no app number). */
    albuminBelowLabRange: z.strictObject({ governance: governanceSchema }),
    bmi: z.strictObject({ governance: governanceSchema, below: positive }),
    intake: z.strictObject({
      governance: governanceSchema,
      proteinBelowGPerKg: z.strictObject({ dialysis: positive, nonDialysis: positive }),
      energyBelowKcalPerKg: positive,
    }),
    /** Loss of body weight within a window: a signal fires when any window's loss exceeds its percent. */
    weightLoss: z.strictObject({
      governance: governanceSchema,
      windows: z.array(z.strictObject({ months: z.number().int().min(1).max(24), percentAbove: positive })).min(1),
    }),
  }),
});

export type MonitoringRules = z.infer<typeof monitoringObject>;
export const monitoringRulesSchema = monitoringObject
  .refine((m) => m.status !== 'approved' || (m.approvedBy && m.approvedAt), { message: 'approved needs approvedBy/approvedAt' })
  .superRefine((m, ctx) => {
    const ids = [m.diaryAssessment.governance, ...m.reminders.map((r) => r.governance), m.pewSignals.albuminBelowLabRange.governance, m.pewSignals.bmi.governance, m.pewSignals.intake.governance, m.pewSignals.weightLoss.governance].map((g) => g.id);
    const dup = ids.find((id, i) => ids.indexOf(id) !== i);
    if (dup) ctx.addIssue({ code: 'custom', message: `duplicate rule id ${dup}` });
    for (const g of [m.diaryAssessment.governance, ...m.reminders.map((r) => r.governance)]) {
      if (!m.sources[g.source]) ctx.addIssue({ code: 'custom', message: `unknown source ${g.source}` });
    }
    for (const g of [m.pewSignals.albuminBelowLabRange.governance, m.pewSignals.bmi.governance, m.pewSignals.intake.governance, m.pewSignals.weightLoss.governance]) {
      if (!m.sources[g.source]) ctx.addIssue({ code: 'custom', message: `unknown source ${g.source}` });
    }
  });

const describe = (m: MonitoringRules, g: z.infer<typeof governanceSchema>): RuleSource => describeRule(m.sources, g);

export type Population = { profiles: string[]; ckdStage: CkdStage | null };

// ---------- 3-day food record ----------

export type DiaryDayInput = { date: string; entries: number; totals: PlanValues };
export type DiaryGroup = {
  kind: 'dialysis' | 'non_dialysis' | 'all';
  dates: string[];
  /** Mean per day; null for a nutrient when any day's value is unknown. */
  average: PlanValues;
  /** Mean intake per kg of the calculation weight; null without a weight or a known value. */
  perKg: { proteinG: number | null; energyKcal: number | null };
};
export type DiaryAssessment =
  | { status: 'not_applicable' | 'blocked' }
  | {
      status: 'complete' | 'incomplete';
      requiredDays: number;
      lookbackDays: number;
      loggedDays: number;
      /** Dialysis patients: which kind of day is still missing. */
      missing: { dialysisDay: boolean; nonDialysisDay: boolean; days: number };
      split: boolean;
      groups: DiaryGroup[];
      source: RuleSource;
    };

const round1 = (n: number) => Math.round(n * 10) / 10;

function averageOf(days: DiaryDayInput[]): PlanValues {
  const keys = Object.keys(days[0]?.totals ?? {}) as Array<keyof PlanValues>;
  const out = {} as PlanValues;
  for (const k of keys) {
    const vals = days.map((d) => d.totals[k]);
    out[k] = vals.some((v) => v === null) ? null : round1(vals.reduce<number>((a, v) => a + (v ?? 0), 0) / days.length);
  }
  return out;
}

function group(kind: DiaryGroup['kind'], days: DiaryDayInput[], weightKg: number | null): DiaryGroup {
  const average = averageOf(days);
  const per = (v: number | null) => (v === null || weightKg === null || weightKg <= 0 ? null : round1(v / weightKg));
  return { kind, dates: days.map((d) => d.date), average, perKg: { proteinG: per(average.protein_g), energyKcal: per(average.energy_kcal) } };
}

/**
 * Food-record assessment from the logged days in the window. Dialysis patients need both a
 * dialysis and a non-dialysis day; the two are shown separately, never blended into one number.
 */
export function assessDiary(
  m: MonitoringRules,
  input: { population: Population; days: DiaryDayInput[]; dialysisDates: ReadonlySet<string>; weightKg: number | null; allowUnapproved: boolean },
): DiaryAssessment {
  const rule = m.diaryAssessment;
  if (!ruleRuns(rule.governance, input.allowUnapproved)) return { status: 'blocked' };
  if (matchPopulation(rule, input.population) !== 'match') return { status: 'not_applicable' };
  const logged = input.days.filter((d) => d.entries > 0).sort((a, b) => a.date.localeCompare(b.date));
  const split = rule.splitDialysisDays && input.population.profiles.includes('hemodialysis');
  const dialysis = logged.filter((d) => input.dialysisDates.has(d.date));
  const nonDialysis = logged.filter((d) => !input.dialysisDates.has(d.date));
  const missing = {
    days: Math.max(0, rule.days - logged.length),
    dialysisDay: split && dialysis.length === 0,
    nonDialysisDay: split && nonDialysis.length === 0,
  };
  const groups: DiaryGroup[] = split
    ? [...(dialysis.length ? [group('dialysis', dialysis, input.weightKg)] : []), ...(nonDialysis.length ? [group('non_dialysis', nonDialysis, input.weightKg)] : [])]
    : logged.length
      ? [group('all', logged, input.weightKg)]
      : [];
  const complete = missing.days === 0 && !missing.dialysisDay && !missing.nonDialysisDay;
  return {
    status: complete ? 'complete' : 'incomplete',
    requiredDays: rule.days,
    lookbackDays: rule.lookbackDays,
    loggedDays: logged.length,
    missing,
    split,
    groups,
    source: describe(m, rule.governance),
  };
}

// ---------- Assessment reminders ----------

export type AssessmentRecord = { kind: AssessmentKind; assessedOn: string; stable: boolean | null };
export type AssessmentDue = {
  kind: ReminderKind;
  lastOn: string | null;
  intervalMonths: number;
  /** null = never assessed: due now. */
  dueOn: string | null;
  overdue: boolean;
  source: RuleSource;
};

/** Calendar months later, clamped to the month's last day (2026-01-31 + 1 → 2026-02-28). */
export function addMonths(date: string, months: number): string {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (mo - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Which assessments the clinical team is due to do, from the last record of each kind. */
export function assessmentsDue(
  m: MonitoringRules,
  input: { population: Population; records: AssessmentRecord[]; today: string; allowUnapproved: boolean },
): AssessmentDue[] {
  const out: AssessmentDue[] = [];
  for (const r of m.reminders) {
    if (!ruleRuns(r.governance, input.allowUnapproved)) continue;
    if (matchPopulation(r, input.population) !== 'match') continue;
    const last = input.records.filter((x) => x.kind === r.kind).sort((a, b) => b.assessedOn.localeCompare(a.assessedOn))[0];
    const interval = last?.stable === true && r.stableIntervalMonths !== null ? r.stableIntervalMonths : r.intervalMonths;
    const dueOn = last ? addMonths(last.assessedOn, interval) : null;
    out.push({ kind: r.kind, lastOn: last?.assessedOn ?? null, intervalMonths: interval, dueOn, overdue: dueOn === null || dueOn <= input.today, source: describe(m, r.governance) });
  }
  return out;
}

// ---------- PEW signals ("talk to your dietitian", never a diagnosis) ----------

export type PewSignalKind = 'albumin_below_lab_range' | 'bmi_low' | 'protein_intake_low' | 'energy_intake_low' | 'weight_loss';
export type PewSignals =
  | { status: 'not_applicable' | 'blocked' }
  | { status: 'evaluated'; signals: Array<{ kind: PewSignalKind; source: RuleSource }>; message: string | null; notEvaluated: PewSignalKind[] };

export function pewSignals(
  m: MonitoringRules,
  input: {
    population: Population;
    /** Latest fresh albumin and the laboratory's own lower limit. */
    albumin: { value: number; referenceLow: number | null } | null;
    bmi: number | null;
    /** Diary assessment (complete only); per-kg means by group. */
    diary: DiaryAssessment;
    /** Body weight series (on hemodialysis: dry weight), any order. */
    weights: WeightPoint[];
    today: string;
    allowUnapproved: boolean;
  },
): PewSignals {
  const p = m.pewSignals;
  if (matchPopulation(p, input.population) !== 'match') return { status: 'not_applicable' };
  const signals: Array<{ kind: PewSignalKind; source: RuleSource }> = [];
  const notEvaluated: PewSignalKind[] = [];
  const runs = (g: z.infer<typeof governanceSchema>) => ruleRuns(g, input.allowUnapproved);

  if (runs(p.albuminBelowLabRange.governance)) {
    if (input.albumin && input.albumin.referenceLow !== null) {
      if (input.albumin.value < input.albumin.referenceLow) signals.push({ kind: 'albumin_below_lab_range', source: describe(m, p.albuminBelowLabRange.governance) });
    } else notEvaluated.push('albumin_below_lab_range');
  }
  if (runs(p.bmi.governance)) {
    if (input.bmi === null) notEvaluated.push('bmi_low');
    else if (input.bmi < p.bmi.below) signals.push({ kind: 'bmi_low', source: describe(m, p.bmi.governance) });
  }
  if (runs(p.intake.governance)) {
    const d = input.diary;
    if (d.status !== 'complete') notEvaluated.push('protein_intake_low', 'energy_intake_low');
    else {
      const dialysis = input.population.profiles.includes('hemodialysis');
      const proteinMin = dialysis ? p.intake.proteinBelowGPerKg.dialysis : p.intake.proteinBelowGPerKg.nonDialysis;
      const values = d.groups.map((g) => g.perKg);
      const src = describe(m, p.intake.governance);
      if (values.some((v) => v.proteinG === null)) notEvaluated.push('protein_intake_low');
      else if (values.some((v) => (v.proteinG ?? 0) < proteinMin)) signals.push({ kind: 'protein_intake_low', source: src });
      if (values.some((v) => v.energyKcal === null)) notEvaluated.push('energy_intake_low');
      else if (values.some((v) => (v.energyKcal ?? 0) < p.intake.energyBelowKcalPerKg)) signals.push({ kind: 'energy_intake_low', source: src });
    }
  }
  if (runs(p.weightLoss.governance)) {
    const losses = p.weightLoss.windows.map((w) => ({ w, pct: weightLossPercent(input.weights, input.today, w.months) }));
    if (losses.every((l) => l.pct === null)) notEvaluated.push('weight_loss');
    else if (losses.some((l) => l.pct !== null && l.pct > l.w.percentAbove)) signals.push({ kind: 'weight_loss', source: describe(m, p.weightLoss.governance) });
  }
  if (![p.albuminBelowLabRange, p.bmi, p.intake, p.weightLoss].some((r) => runs(r.governance))) return { status: 'blocked' };
  return { status: 'evaluated', signals, message: signals.length ? p.message : null, notEvaluated };
}


export type WeightPoint = { measuredOn: string; weightKg: number };

/**
 * Weight lost within the last `months` (up to today), in % of the oldest weight in that window:
 * (oldest − newest) / oldest × 100. Negative = gain. null when the window holds fewer than two
 * measurements on different days: never guessed from older or missing data.
 */
export function weightLossPercent(weights: WeightPoint[], today: string, months: number): number | null {
  const from = addMonths(today, -months);
  const inWindow = weights.filter((w) => w.measuredOn >= from && w.measuredOn <= today).sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
  if (inWindow.length < 2) return null;
  const oldest = inWindow[0]!;
  const newest = inWindow[inWindow.length - 1]!;
  if (oldest.measuredOn === newest.measuredOn) return null;
  return Math.round(((oldest.weightKg - newest.weightKg) / oldest.weightKg) * 1000) / 10;
}
