import { z } from 'zod';
import type { StopState } from '../safety.js';

// Daily fluid target from versioned, sourced rules (CLAUDE.md §7, §8). Rules are DATA
// (apps/api/content/rules/fluid.v*.json); this file only interprets them. No number here.

const key = z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/);

export const FLUID_TARGET_KINDS = ['minimum', 'maximum'] as const;
export type FluidTargetKind = (typeof FLUID_TARGET_KINDS)[number];

export const ruleSourceSchema = z.strictObject({
  /** e.g. "EAU Guidelines on Urolithiasis" */
  guideline: z.string().min(1),
  version: z.string().min(1),
  /** Chapter / statement the value comes from. */
  section: z.string().min(1),
  /** Short paraphrase of the recommendation (not a copy of the guideline text). */
  statement: z.string().min(1),
  url: z.url().optional(),
});
export type RuleSource = z.infer<typeof ruleSourceSchema>;

export const fluidRuleSchema = z.strictObject({
  id: key,
  /** Applies when the patient's fluid-relevant profiles are exactly this set. */
  profiles: z.array(key).min(1),
  kind: z.enum(FLUID_TARGET_KINDS),
  valueMl: z.number().int().positive(),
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
    /**
     * Profiles that do not change the fluid target according to the sources (e.g. no
     * fluid volume recommendation for diabetes). Every other profile needs a rule.
     */
    neutralProfiles: z.array(key).default([]),
    rules: z.array(fluidRuleSchema),
  })
  .refine((d) => d.status === 'draft' || (d.approvedBy && d.approvedAt), {
    message: 'approved ruleset needs approvedBy and approvedAt',
    path: ['status'],
  })
  .refine((d) => new Set(d.rules.map((r) => r.id)).size === d.rules.length, { message: 'duplicate rule id', path: ['rules'] })
  .refine(
    (d) => {
      const sets = d.rules.map((r) => [...r.profiles].sort().join('+'));
      return new Set(sets).size === sets.length;
    },
    { message: 'two rules for the same profile set', path: ['rules'] },
  );
export type FluidRuleset = z.infer<typeof fluidRulesetSchema>;

export type FluidTargetStatus = 'ready' | 'no_rule' | 'incomplete_data' | StopState;

export type FluidTargetResult = {
  status: FluidTargetStatus;
  /** Only when `ready`. */
  target: { kind: FluidTargetKind; ml: number; ruleId: string; source: RuleSource } | null;
  /** Fluid-relevant profiles that were considered (after removing neutral ones). */
  relevantProfiles: string[];
};

/**
 * Pick the rule for one patient. Deterministic and conservative:
 * - a questionnaire stop wins (no plan; its safety state is returned);
 * - unanswered diagnoses → incomplete_data;
 * - exactly one rule for the exact set of relevant profiles → ready;
 * - several relevant profiles without a combined rule → requires_clinician_review
 *   (CLAUDE.md §7: do not add or average disease targets);
 * - otherwise → no_rule (no guideline value: the doctor's advice applies).
 */
export function resolveFluidTarget(
  ruleset: FluidRuleset,
  input: { profiles: string[]; stops: Array<{ status: StopState }>; diagnosesAnswered: boolean },
): FluidTargetResult {
  const neutral = new Set(ruleset.neutralProfiles);
  const relevantProfiles = input.profiles.filter((p) => !neutral.has(p)).sort();
  const none = (status: FluidTargetStatus): FluidTargetResult => ({ status, target: null, relevantProfiles });

  const stop = input.stops[0];
  if (stop) return none(stop.status);
  if (!input.diagnosesAnswered) return none('incomplete_data');
  if (relevantProfiles.length === 0) return none('no_rule');

  const wanted = relevantProfiles.join('+');
  const rule = ruleset.rules.find((r) => [...r.profiles].sort().join('+') === wanted);
  if (rule) {
    return {
      status: 'ready',
      target: { kind: rule.kind, ml: rule.valueMl, ruleId: rule.id, source: rule.source },
      relevantProfiles,
    };
  }
  return none(relevantProfiles.length > 1 ? 'requires_clinician_review' : 'no_rule');
}
