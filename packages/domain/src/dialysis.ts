import { z } from 'zod';
import { msg } from './text.js';

// Hemodialysis records (CLAUDE.md §6, §8): dry weight, sessions with pre/post weights,
// residual urine output, and interdialytic weight gain (IDWG). No clinical threshold here:
// alert thresholds live in content/rules/nutrition-guidelines.v*.json.

/** Sanity bounds for a body weight entry (technical, not clinical). */
export const WEIGHT_MIN_KG = 20;
export const WEIGHT_MAX_KG = 300;
/** Sanity bound for one 24-hour urine volume (technical). */
export const URINE_MAX_ML = 10000;
/** Sanity bounds for one session's duration (technical, not clinical). */
export const SESSION_MIN_MINUTES = 30;
export const SESSION_MAX_MINUTES = 720;

export const weightKgSchema = z
  .number()
  .min(WEIGHT_MIN_KG, msg('weight_min', { min: WEIGHT_MIN_KG }))
  .max(WEIGHT_MAX_KG, msg('weight_max', { max: WEIGHT_MAX_KG }));

/** Dry weight as prescribed by the nephrologist, valid from a date. */
export const createDryWeightSchema = z.object({
  weightKg: weightKgSchema,
  effectiveFrom: z.iso.date(),
});
export type CreateDryWeightInput = z.infer<typeof createDryWeightSchema>;

/** One dialysis session. Post weight may be added later by a new record for the same date. */
export const createDialysisSessionSchema = z.object({
  sessionDate: z.iso.date(),
  preWeightKg: weightKgSchema,
  postWeightKg: weightKgSchema.optional(),
  /** Session length, for the estimated ultrafiltration rate. Optional: unknown is not guessed. */
  durationMinutes: z
    .number()
    .int()
    .min(SESSION_MIN_MINUTES, msg('minutes_min', { min: SESSION_MIN_MINUTES }))
    .max(SESSION_MAX_MINUTES, msg('minutes_max', { max: SESSION_MAX_MINUTES }))
    .optional(),
});
export type CreateDialysisSessionInput = z.infer<typeof createDialysisSessionSchema>;

/**
 * Residual urine collected over 24 hours. 0 is a real measurement (anuria); a missing
 * record is NOT anuria (CLAUDE.md §8).
 */
export const createUrineOutputSchema = z.object({
  volumeMl: z.number().int().min(0, msg('amount_negative')).max(URINE_MAX_ML, msg('max_ml', { max: URINE_MAX_ML })),
  periodHours: z.literal(24).default(24),
  measuredOn: z.iso.date(),
});
export type CreateUrineOutputInput = z.input<typeof createUrineOutputSchema>;

export type SessionWeights = { sessionDate: string; preWeightKg: number; postWeightKg: number | null; durationMinutes?: number | null };
export type DryWeightRecord = { weightKg: number; effectiveFrom: string };

export type IdwgEntry = {
  /** The session whose pre-dialysis weight is compared. */
  sessionDate: string;
  previousSessionDate: string;
  /** Days between the two sessions (e.g. 2 or 3). */
  gapDays: number;
  /** pre(this) − post(previous), kg. null if the previous post weight is missing. */
  idwgKg: number | null;
  /** Dry weight valid on this session's date; null if none recorded. */
  dryWeightKg: number | null;
  /** idwgKg as % of dry weight; null when either is missing. */
  percentOfDryWeight: number | null;
  /** This session's length; null if not recorded. */
  durationMinutes: number | null;
  /** This session's post-dialysis weight. */
  postWeightKg: number | null;
};

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Dry weight in effect on `date` ('YYYY-MM-DD'): the latest with effectiveFrom ≤ date. */
export function dryWeightOn(records: DryWeightRecord[], date: string): number | null {
  const valid = records.filter((r) => r.effectiveFrom <= date).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return valid[0]?.weightKg ?? null;
}

/**
 * IDWG between consecutive sessions (sorted by date). Each entry says what it is based on;
 * missing weights give null, never 0. Whether a gap is "valid" for monitoring is a clinical
 * definition and is left to the monitor's approved parameters.
 */
export function computeIdwg(sessions: SessionWeights[], dryWeights: DryWeightRecord[]): IdwgEntry[] {
  const sorted = [...sessions].sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));
  const out: IdwgEntry[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (!prev || !cur) continue;
    const idwgKg = prev.postWeightKg === null ? null : round(cur.preWeightKg - prev.postWeightKg, 2);
    const dryWeightKg = dryWeightOn(dryWeights, cur.sessionDate);
    out.push({
      sessionDate: cur.sessionDate,
      previousSessionDate: prev.sessionDate,
      gapDays: daysBetween(prev.sessionDate, cur.sessionDate),
      idwgKg,
      dryWeightKg,
      percentOfDryWeight: idwgKg !== null && dryWeightKg ? round((idwgKg / dryWeightKg) * 100, 1) : null,
      durationMinutes: cur.durationMinutes ?? null,
      postWeightKg: cur.postWeightKg,
    });
  }
  return out;
}
