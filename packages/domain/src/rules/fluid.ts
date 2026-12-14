import type { StopState } from '../safety.js';
import { type CkdStage, describeRule, matchPopulation, type NutritionGuidelines, ruleRuns, type RuleSource } from './guidelines.js';

// Fluid management from the versioned clinical reference (CLAUDE.md §7, §8). The numbers are DATA
// (apps/api/content/rules/nutrition-guidelines.v*.json); this file only interprets them.
//
// The app never CALCULATES a daily fluid limit (UKKA_HD gives no number): a limit comes only from
// the clinician / dialysis team. Without one, intake is tracked.
//   recommendFluid()  per disease, from its own (fixed, sourced) rule
//   resolveFluid()    clinician's prescription first; never average/add; minimum vs maximum = conflict

export const FLUID_PARAMETERS = ['fluid_intake', 'urine_volume'] as const;
export type FluidParameter = (typeof FLUID_PARAMETERS)[number];
export const FLUID_TARGET_KINDS = ['minimum', 'maximum'] as const;
export type FluidTargetKind = (typeof FLUID_TARGET_KINDS)[number];

export type FluidRecommendation = {
  ruleId: string;
  parameter: FluidParameter;
  kind: FluidTargetKind;
  ml: number;
  upperMl: number | null;
  guidance: string | null;
  source: RuleSource;
};

/** A rule that might apply but cannot be evaluated: missing input, or an answer that needs the doctor. */
export type MissingInput = { ruleId: string; input: 'ckd_stage' };
export type FluidReview = { ruleId: string; reason: 'answer_review'; field: string };

export type FluidContext = {
  profiles: string[];
  ckdStage: CkdStage | null;
  answers: Record<string, unknown>;
  allowUnapproved: boolean;
};

export function recommendFluid(
  g: NutritionGuidelines,
  ctx: FluidContext,
): { recommendations: FluidRecommendation[]; missing: MissingInput[]; reviews: FluidReview[]; prescriptionOnly: boolean } {
  const neutral = new Set(g.fluid.neutralProfiles);
  const pop = { profiles: ctx.profiles.filter((p) => !neutral.has(p)), ckdStage: ctx.ckdStage };
  const recommendations: FluidRecommendation[] = [];
  const missing: MissingInput[] = [];
  const reviews: FluidReview[] = [];

  for (const rule of g.fluid.rules) {
    if (!ruleRuns(rule.governance, ctx.allowUnapproved)) continue;
    const m = matchPopulation(rule, pop);
    if (m === 'no') continue;
    const stoneType = ctx.answers['stones.type'];
    if (rule.stoneTypes && !(typeof stoneType === 'string' && rule.stoneTypes.includes(stoneType))) continue;
    if (m === 'needs_stage') {
      missing.push({ ruleId: rule.governance.id, input: 'ckd_stage' });
      continue;
    }
    const flagged = rule.reviewIfAnswers.find((a) => ctx.answers[a.field] === a.equals);
    if (flagged) {
      reviews.push({ ruleId: rule.governance.id, reason: 'answer_review', field: flagged.field });
      continue;
    }
    const profile = rule.reviewIfProfiles.find((p) => ctx.profiles.includes(p));
    if (profile) {
      reviews.push({ ruleId: rule.governance.id, reason: 'answer_review', field: `profile.${profile}` });
      continue;
    }
    recommendations.push({
      ruleId: rule.governance.id,
      parameter: rule.parameter,
      kind: rule.kind,
      ml: rule.ml,
      upperMl: rule.upperMl,
      guidance: rule.guidance,
      source: describeRule(g.sources, rule.governance),
    });
  }
  const po = g.fluid.prescriptionOnly;
  const prescriptionOnly = ruleRuns(po.governance, ctx.allowUnapproved) && po.profiles.some((p) => ctx.profiles.includes(p));
  return { recommendations, missing, reviews, prescriptionOnly };
}

/** A clinician's individual daily fluid prescription: always first. */
export type FluidPrescription = { kind: FluidTargetKind; ml: number; prescribedBy: string; prescribedAt: string };

export type FluidResolution =
  | { status: 'prescribed'; prescription: FluidPrescription; recommendations: FluidRecommendation[]; conflict: boolean }
  | { status: 'guideline'; recommendations: FluidRecommendation[] }
  /** No app-calculated number: the clinician / dialysis team sets the limit; intake is tracked. */
  | { status: 'monitoring'; reason: 'prescription_only'; note: string; source: RuleSource }
  | { status: 'requires_clinician_review'; reason: 'min_max_conflict' | 'answer_review'; recommendations: FluidRecommendation[] }
  | { status: 'incomplete_data'; missing: MissingInput[]; recommendations: FluidRecommendation[] }
  | { status: 'no_rule' }
  | { status: StopState };

/** Two minimums of the same parameter → the higher; two maximums → the lower. */
function combineSameKind(recs: FluidRecommendation[]): FluidRecommendation[] {
  const best = new Map<string, FluidRecommendation>();
  for (const r of recs) {
    const k = `${r.parameter}:${r.kind}`;
    const cur = best.get(k);
    if (!cur || (r.kind === 'minimum' ? r.ml > cur.ml : r.ml < cur.ml)) best.set(k, r);
  }
  return [...best.values()];
}

/**
 * Priority: 1 clinician's prescription · 2 prescription-only profiles (hemodialysis) → monitoring ·
 * 3 fixed rules. Minimum against maximum is a conflict for the doctor. Nothing is averaged or added.
 */
export function resolveFluid(
  g: NutritionGuidelines,
  input: {
    stops: Array<{ status: StopState }>;
    diagnosesAnswered: boolean;
    recommendations: FluidRecommendation[];
    missing: MissingInput[];
    reviews: FluidReview[];
    prescriptionOnly: boolean;
    prescription: FluidPrescription | null;
  },
): FluidResolution {
  const recs = combineSameKind(input.recommendations);
  const conflict = recs.some((r) => r.kind === 'minimum') && recs.some((r) => r.kind === 'maximum');

  if (input.prescription) return { status: 'prescribed', prescription: input.prescription, recommendations: recs, conflict };
  const stop = input.stops[0];
  if (stop) return { status: stop.status };
  if (!input.diagnosesAnswered) return { status: 'incomplete_data', missing: [], recommendations: [] };
  if (input.prescriptionOnly) {
    const po = g.fluid.prescriptionOnly;
    return { status: 'monitoring', reason: 'prescription_only', note: po.sodiumLink, source: describeRule(g.sources, po.governance) };
  }
  if (input.reviews.length > 0) return { status: 'requires_clinician_review', reason: 'answer_review', recommendations: recs };
  if (conflict) return { status: 'requires_clinician_review', reason: 'min_max_conflict', recommendations: recs };
  if (input.missing.length > 0) return { status: 'incomplete_data', missing: input.missing, recommendations: recs };
  if (recs.length === 0) return { status: 'no_rule' };
  return { status: 'guideline', recommendations: recs };
}

/** The daily intake number the app tracks against; null when there is none (intake is still tracked). */
export function intakeTarget(resolution: FluidResolution): { kind: FluidTargetKind; ml: number } | null {
  if (resolution.status === 'prescribed') return { kind: resolution.prescription.kind, ml: resolution.prescription.ml };
  if (resolution.status !== 'guideline') return null;
  const intake = resolution.recommendations.filter((r) => r.parameter === 'fluid_intake');
  return intake.length === 1 && intake[0] ? { kind: intake[0].kind, ml: intake[0].ml } : null;
}

/** "Drink" reminders: only when the result asks to drink more and nothing restricts fluid. */
export function remindToDrink(resolution: FluidResolution): boolean {
  if (resolution.status === 'prescribed') return resolution.prescription.kind === 'minimum';
  if (resolution.status !== 'guideline') return false;
  return resolution.recommendations.every((r) => r.kind === 'minimum');
}

// ---------- Hemodialysis monitoring (soft alerts: assessment, never diagnosis or treatment) ----------

const round1 = (n: number) => Math.round(n * 10) / 10;

/** IDWG at or above the configured % of the target (dry) weight. */
export function idwgAlert(percentOfDryWeight: number | null, alertPercent: number): boolean {
  return percentOfDryWeight !== null && percentOfDryWeight >= alertPercent;
}

/** Estimated ultrafiltration rate (ml/h/kg) = weight gain (ml) / session hours / target weight (kg). Informational. */
export function ufRate(idwgKg: number | null, durationMinutes: number | null, targetWeightKg: number | null): number | null {
  if (idwgKg === null || durationMinutes === null || durationMinutes <= 0 || targetWeightKg === null || targetWeightKg <= 0) return null;
  return round1((idwgKg * 1000) / (durationMinutes / 60) / targetWeightKg);
}

export function ufRateAlert(rate: number | null, alertAbove: number): boolean {
  return rate !== null && rate > alertAbove;
}

/**
 * Post-dialysis weight more than `alertAboveKg` over the target weight in the last N sessions.
 * null when "sustained" (N) is not defined in the reference yet: not evaluated, never guessed.
 */
export function aboveTargetWeightAlert(
  sessions: Array<{ postWeightKg: number | null; dryWeightKg: number | null }>,
  alertAboveKg: number,
  consecutiveSessions: number | null,
): boolean | null {
  if (consecutiveSessions === null) return null;
  const last = sessions.slice(-consecutiveSessions);
  if (last.length < consecutiveSessions) return false;
  return last.every((s) => s.postWeightKg !== null && s.dryWeightKg !== null && s.postWeightKg - s.dryWeightKg > alertAboveKg);
}
