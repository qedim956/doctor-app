import { z } from 'zod';
import { LAB_TYPES, type LabType } from '../labs.js';
import { CKD_STAGES, type CkdStage, describeRule, governanceSchema, type RuleSource, ruleRuns } from './guidelines.js';

// Kidney transplant: "lab due" reminders from the transplant date and the latest results
// (KDIGO KTR 2009, owner decisions 2026-12-19). A reminder is not a diagnosis and never names a drug or dose.
// The intervals live in content/rules/monitoring.v*.json; this file only applies them.

const day = z.number().int().min(0).max(3650);
const interval = z.number().int().min(1).max(730);

/** A period counted in days since the transplant; `intervalDays` null = once in the period. */
const periodSchema = z.strictObject({ fromDay: day, toDay: day.nullable(), intervalDays: interval.nullable() });

const scheduleSchema = z.strictObject({
  governance: governanceSchema,
  kind: z.string().min(1),
  /** Results of these types count; `all`: every type is needed (e.g. a complete lipid profile). */
  labTypes: z.array(z.enum(LAB_TYPES)).min(1),
  match: z.enum(['any', 'all']),
  /** Only in these doctor-set transplant phases (absent = any, phase set or not). */
  phases: z.array(z.enum(['early', 'stable', 'dysfunction'])).min(1).optional(),
  /** Not when any of these profiles is present (e.g. NODAT screening only without diabetes). */
  excludeProfiles: z.array(z.string().min(1)),
  /** By days since the transplant … */
  periods: z.array(periodSchema).optional(),
  /** … or by the CKD T stage (null interval = once after the transplant). */
  byStage: z.partialRecord(z.enum(CKD_STAGES), interval.nullable()).optional(),
});

export const labRemindersSchema = z.strictObject({
  governance: governanceSchema,
  profiles: z.array(z.string().min(1)).min(1),
  excludeProfiles: z.array(z.string().min(1)),
  /** eGFR → CKD stage, used only to pick an interval (never shown to the patient: K4). Lowest eGFR of each stage. */
  gfrCategories: z.strictObject({ governance: governanceSchema, minEgfr: z.record(z.enum(CKD_STAGES), z.number().min(0)) }),
  schedules: z.array(scheduleSchema),
  /** Lab value signals to the doctor (patient: "talk to your doctor"). */
  labSignals: z.array(z.strictObject({ governance: governanceSchema, kind: z.string().min(1), labType: z.enum(LAB_TYPES), atLeast: z.number().positive() })),
  /** Home blood pressure: mean of at least `minReadings` in the last `days` at or above the limit. Numbers null = not decided. */
  bloodPressure: z.strictObject({
    governance: governanceSchema,
    systolicAtLeast: z.number().int().positive(),
    diastolicAtLeast: z.number().int().positive(),
    minReadings: z.number().int().min(1).nullable(),
    days: z.number().int().min(1).nullable(),
  }),
  /** Weight gain of at least `kg` within `days`. Numbers null = not decided. */
  /** Rapid weight gain: any window (kg within days) → doctor signal; the listed answers are shown as extra risk signs. */
  weightGain: z.strictObject({
    governance: governanceSchema,
    windows: z.array(z.strictObject({ kg: z.number().positive(), days: z.number().int().min(1) })),
    riskAnswers: z.array(z.string().min(1)).default([]),
  }),
});
export type LabReminderRules = z.infer<typeof labRemindersSchema>;

export type LabReminder =
  | { kind: string; status: 'due'; labTypes: LabType[]; lastOn: string | null; dueOn: string; overdue: boolean; source: RuleSource }
  | { kind: string; status: 'stage_unknown'; labTypes: LabType[]; source: RuleSource };

export type TransplantSignal = {
  kind: string;
  source: RuleSource;
  /** Weight gain: the window that fired and extra risk signs present (answers, high home BP). */
  detail?: { kg: number; days: number; gainKg: number; riskSigns: string[] };
};

export type LabRemindersResult =
  | { status: 'not_applicable' }
  /** Transplant date missing: no reminder can be dated (doctor note). */
  | { status: 'no_transplant_date' }
  | { status: 'evaluated'; reminders: LabReminder[]; signals: TransplantSignal[] };

const DAY_MS = 86_400_000;
const toDay = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY_MS);
const fromDay = (d: number) => new Date(d * DAY_MS).toISOString().slice(0, 10);

/** CKD stage of an eGFR by the content categories; null when unknown. */
export function stageOfEgfr(r: LabReminderRules, egfr: number | null): CkdStage | null {
  if (egfr === null) return null;
  const ordered = [...CKD_STAGES].sort((a, b) => r.gfrCategories.minEgfr[b] - r.gfrCategories.minEgfr[a]);
  return ordered.find((s) => egfr >= r.gfrCategories.minEgfr[s]) ?? null;
}

export type LabRemindersInput = {
  profiles: readonly string[];
  transplantDate: string | null;
  phase: 'early' | 'stable' | 'dysfunction' | 'unknown' | null;
  /** Stage for the intervals: from a fresh eGFR, else the intake answer (owner 2026-12-19). */
  stage: CkdStage | null;
  /** Every lab result date by type (yyyy-mm-dd), any order. */
  labDates: Partial<Record<LabType, readonly string[]>>;
  /** Latest fresh value per type, canonical unit. */
  freshValues: Partial<Record<LabType, number>>;
  /** Home blood pressure readings. */
  bloodPressure: ReadonlyArray<{ on: string; systolic: number; diastolic: number }>;
  /** Body weight records. */
  weights: ReadonlyArray<{ on: string; kg: number }>;
  /** Intake answers (yes/no) for the weight-gain risk signs. */
  answers?: Readonly<Record<string, unknown>>;
  today: string;
  allowUnapproved: boolean;
};

export function labReminders(r: LabReminderRules | undefined, sources: Parameters<typeof describeRule>[0], input: LabRemindersInput): LabRemindersResult {
  const has = (p: string) => input.profiles.includes(p);
  if (!r || !ruleRuns(r.governance, input.allowUnapproved) || !r.profiles.some(has) || r.excludeProfiles.some(has)) return { status: 'not_applicable' };
  if (!input.transplantDate || Number.isNaN(Date.parse(input.transplantDate))) return { status: 'no_transplant_date' };

  const tx = toDay(input.transplantDate);
  const today = toDay(input.today);
  const since = today - tx;
  const src = (g: LabReminderRules['governance']) => describeRule(sources, g);
  const reminders: LabReminder[] = [];

  for (const s of r.schedules) {
    if (!ruleRuns(s.governance, input.allowUnapproved) || s.excludeProfiles.some(has)) continue;
    if (s.phases && !(input.phase !== null && input.phase !== 'unknown' && (s.phases as readonly string[]).includes(input.phase))) continue;
    // Only results from the transplant date on count.
    const latestOf = (t: LabType) => Math.max(-Infinity, ...(input.labDates[t] ?? []).map(toDay).filter((d) => d >= tx));
    const lasts = s.labTypes.map(latestOf);
    const last = s.match === 'all' ? Math.min(...lasts) : Math.max(...lasts);
    const lastDay = Number.isFinite(last) ? last : null;

    let start: number;
    let every: number | null;
    if (s.byStage) {
      if (input.stage === null) {
        reminders.push({ kind: s.kind, status: 'stage_unknown', labTypes: s.labTypes, source: src(s.governance) });
        continue;
      }
      const v = s.byStage[input.stage];
      if (v === undefined) continue;
      start = 0;
      every = v;
    } else if (s.periods) {
      const p = s.periods.find((x) => since >= x.fromDay && (x.toDay === null || since < x.toDay));
      if (!p) continue;
      start = p.fromDay;
      every = p.intervalDays;
    } else {
      start = 0;
      every = null;
    }

    let due: number | null;
    if (every === null) due = lastDay === null ? tx + start : null; // once
    else due = lastDay === null ? tx + start : lastDay + every;
    if (due === null) continue;
    reminders.push({ kind: s.kind, status: 'due', labTypes: s.labTypes, lastOn: lastDay === null ? null : fromDay(lastDay), dueOn: fromDay(due), overdue: due <= today, source: src(s.governance) });
  }

  const signals: TransplantSignal[] = [];
  for (const x of r.labSignals) {
    if (!ruleRuns(x.governance, input.allowUnapproved)) continue;
    const v = input.freshValues[x.labType];
    if (v !== undefined && v >= x.atLeast) signals.push({ kind: x.kind, source: src(x.governance) });
  }

  const bp = r.bloodPressure;
  if (bp.minReadings !== null && bp.days !== null && ruleRuns(bp.governance, input.allowUnapproved)) {
    const recent = input.bloodPressure.filter((b) => today - toDay(b.on) < bp.days! && toDay(b.on) <= today);
    if (recent.length >= bp.minReadings) {
      const mean = (k: 'systolic' | 'diastolic') => recent.reduce((a, b) => a + b[k], 0) / recent.length;
      if (mean('systolic') >= bp.systolicAtLeast || mean('diastolic') >= bp.diastolicAtLeast) signals.push({ kind: 'blood_pressure_high', source: src(bp.governance) });
    }
  }

  const wg = r.weightGain;
  if (wg.windows.length > 0 && ruleRuns(wg.governance, input.allowUnapproved)) {
    // The newest weight (recorded within the window, so an old episode does not stay) against the lowest earlier one.
    const sorted = [...input.weights].filter((w) => toDay(w.on) <= today).sort((a, b) => a.on.localeCompare(b.on));
    const latest = sorted[sorted.length - 1];
    for (const win of latest ? wg.windows : []) {
      if (today - toDay(latest!.on) > win.days) continue;
      const earlier = sorted.filter((w) => w !== latest && toDay(latest!.on) - toDay(w.on) <= win.days && toDay(w.on) < toDay(latest!.on));
      if (earlier.length === 0) continue;
      const gainKg = Math.round((latest!.kg - Math.min(...earlier.map((w) => w.kg))) * 10) / 10;
      if (gainKg < win.kg) continue;
      const riskSigns = wg.riskAnswers.filter((k) => input.answers?.[k] === true);
      if (signals.some((x) => x.kind === 'blood_pressure_high')) riskSigns.push('blood_pressure_high');
      signals.push({ kind: 'weight_gain_fast', source: src(wg.governance), detail: { kg: win.kg, days: win.days, gainKg, riskSigns } });
      break;
    }
  }

  return { status: 'evaluated', reminders, signals };
}
