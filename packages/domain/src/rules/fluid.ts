import { z } from 'zod';
import type { StopState } from '../safety.js';

// Fluid management from versioned, sourced rules (CLAUDE.md §7, §8). The rules are DATA
// (apps/api/content/rules/fluid.v*.json); this file only interprets them. No numbers here.
//
// Two separate steps (owner decision 2026-12-02):
//   FluidRecommendationEngine  recommendFluid()  per disease, from its own rule
//   FluidConflictResolver      resolveFluid()    doctor prescription first; never average/add;
//                                                minimum vs maximum = conflict for the doctor

const key = z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/);

export const FLUID_PARAMETERS = ['fluid_intake', 'urine_volume'] as const;
export type FluidParameter = (typeof FLUID_PARAMETERS)[number];
export const FLUID_TARGET_KINDS = ['minimum', 'maximum'] as const;
export type FluidTargetKind = (typeof FLUID_TARGET_KINDS)[number];

export const ruleSourceSchema = z.strictObject({
  guideline: z.string().min(1),
  version: z.string().min(1),
  section: z.string().min(1),
  /** Short paraphrase (not a copy of the guideline text). */
  statement: z.string().min(1),
  url: z.url().optional(),
});
export type RuleSource = z.infer<typeof ruleSourceSchema>;

const fixedValue = z.strictObject({
  type: z.literal('fixed'),
  ml: z.number().int().positive(),
  /** Upper end when the source gives a range (shown, not enforced). */
  upperMl: z.number().int().positive().optional(),
});
/** Daily allowance = measured 24-h residual urine + addMl (hemodialysis, option c). */
const residualUrinePlus = z.strictObject({
  type: z.literal('residual_urine_plus'),
  addMl: z.number().int().nonnegative(),
});

export const fluidRuleSchema = z.strictObject({
  id: key,
  /** Questionnaire profile this rule belongs to. */
  profile: key,
  parameter: z.enum(FLUID_PARAMETERS),
  kind: z.enum(FLUID_TARGET_KINDS),
  value: z.discriminatedUnion('type', [fixedValue, residualUrinePlus]),
  /** Extra text for the patient, e.g. general intake guidance next to a urine target. */
  guidance: z.string().optional(),
  source: ruleSourceSchema,
  todo: z.string().optional(),
});
export type FluidRule = z.infer<typeof fluidRuleSchema>;

export const fluidRulesetSchema = z
  .strictObject({
    key: z.literal('fluid'),
    version: z.number().int().positive(),
    status: z.enum(['draft', 'approved']),
    approvedBy: z.string().optional(),
    approvedAt: z.iso.date().optional(),
    /** Profiles with no fluid recommendation in the sources: they add nothing. */
    neutralProfiles: z.array(key).default([]),
    /** A residual-urine measurement older than this is not used ("outdated"). */
    urineFreshnessMonths: z.number().int().positive(),
    rules: z.array(fluidRuleSchema),
    /** InterdialyticWeightGainMonitor: alert when IDWG ≥ this % of dry weight. */
    idwg: z.strictObject({ alertPercent: z.number().positive(), source: ruleSourceSchema }),
  })
  .refine((d) => d.status === 'draft' || (d.approvedBy && d.approvedAt), {
    message: 'approved ruleset needs approvedBy and approvedAt',
    path: ['status'],
  })
  .refine((d) => new Set(d.rules.map((r) => r.id)).size === d.rules.length, { message: 'duplicate rule id', path: ['rules'] });
export type FluidRuleset = z.infer<typeof fluidRulesetSchema>;

// ---------- FluidRecommendationEngine ----------

export type FluidRecommendation = {
  ruleId: string;
  profile: string;
  parameter: FluidParameter;
  kind: FluidTargetKind;
  ml: number;
  upperMl: number | null;
  /** How the number was obtained, e.g. "300 ml sidik + 500 ml". */
  basis: string | null;
  guidance: string | null;
  source: RuleSource;
};

export type MissingInput = { ruleId: string; profile: string; input: 'residual_urine' };

export type FluidContext = {
  profiles: string[];
  /** Latest 24-h residual urine that is still fresh; null when unknown (never 0 by default). */
  residualUrineMl: number | null;
};

/** One recommendation per applicable rule; a rule whose inputs are missing is reported, not guessed. */
export function recommendFluid(
  ruleset: FluidRuleset,
  ctx: FluidContext,
): { recommendations: FluidRecommendation[]; missing: MissingInput[] } {
  const neutral = new Set(ruleset.neutralProfiles);
  const active = new Set(ctx.profiles.filter((p) => !neutral.has(p)));
  const recommendations: FluidRecommendation[] = [];
  const missing: MissingInput[] = [];

  for (const rule of ruleset.rules) {
    if (!active.has(rule.profile)) continue;
    const common = {
      ruleId: rule.id,
      profile: rule.profile,
      parameter: rule.parameter,
      kind: rule.kind,
      guidance: rule.guidance ?? null,
      source: rule.source,
    };
    if (rule.value.type === 'fixed') {
      recommendations.push({ ...common, ml: rule.value.ml, upperMl: rule.value.upperMl ?? null, basis: null });
    } else if (ctx.residualUrineMl === null) {
      missing.push({ ruleId: rule.id, profile: rule.profile, input: 'residual_urine' });
    } else {
      recommendations.push({
        ...common,
        ml: ctx.residualUrineMl + rule.value.addMl,
        upperMl: null,
        basis: `${ctx.residualUrineMl} ml sidik + ${rule.value.addMl} ml`,
      });
    }
  }
  return { recommendations, missing };
}

// ---------- FluidConflictResolver ----------

/** A clinician's individual daily fluid prescription: always first. */
export type FluidPrescription = { kind: FluidTargetKind; ml: number; prescribedBy: string; prescribedAt: string };

export type FluidResolution =
  | { status: 'prescribed'; prescription: FluidPrescription; recommendations: FluidRecommendation[]; conflict: boolean }
  | { status: 'guideline'; recommendations: FluidRecommendation[] }
  | { status: 'requires_clinician_review'; reason: 'min_max_conflict'; recommendations: FluidRecommendation[] }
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
 * Priority (owner, 2026-12-02): 1 doctor's prescription · 2/4 maximums · 3 minimums.
 * Minimum against maximum is a conflict: no automatic number, the doctor decides.
 * Nothing is ever averaged or added; a missing input stops the calculation.
 */
export function resolveFluid(input: {
  stops: Array<{ status: StopState }>;
  diagnosesAnswered: boolean;
  recommendations: FluidRecommendation[];
  missing: MissingInput[];
  prescription: FluidPrescription | null;
}): FluidResolution {
  const recs = combineSameKind(input.recommendations);
  const conflict = recs.some((r) => r.kind === 'minimum') && recs.some((r) => r.kind === 'maximum');

  if (input.prescription) return { status: 'prescribed', prescription: input.prescription, recommendations: recs, conflict };
  const stop = input.stops[0];
  if (stop) return { status: stop.status };
  if (!input.diagnosesAnswered) return { status: 'incomplete_data', missing: [], recommendations: [] };
  if (conflict) return { status: 'requires_clinician_review', reason: 'min_max_conflict', recommendations: recs };
  if (input.missing.length > 0) return { status: 'incomplete_data', missing: input.missing, recommendations: recs };
  if (recs.length === 0) return { status: 'no_rule' };
  return { status: 'guideline', recommendations: recs };
}

/** The daily intake number the app tracks against (progress, reminders, over-limit alert). */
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

// ---------- InterdialyticWeightGainMonitor ----------

/** Monitoring alert only: not a diagnosis and not a change of the fluid limit. */
export function idwgAlert(percentOfDryWeight: number | null, alertPercent: number): boolean {
  return percentOfDryWeight !== null && percentOfDryWeight >= alertPercent;
}
