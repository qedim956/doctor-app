import { z } from 'zod';
import { STONE_FINDINGS, STONE_URINE_PARAMETERS } from '../stones.js';

// One versioned clinical reference for every nutrition and fluid number (CLAUDE.md §7, §8).
// The values live in apps/api/content/rules/nutrition-guidelines.v*.json; code only applies them.
// Every rule carries governance metadata: category, source, evidence grade, populations,
// exclusions, approver and approval state.

export const SOURCE_IDS = [
  'KDOQI2020',
  'KDOQI2020_ASSESS',
  'KDIGO2017',
  'UKKA_HD',
  'ISRNM',
  'ISRNM_PEW',
  'EAU_UROLITHIASIS',
  'EAU_UROLITHIASIS_2025',
  'KDIGO_KTR_2009',
  'KTR_NUTRITION_REVIEW_2023',
  'KDIGO_GN_2021',
  'KDIGO_IGAN_2025',
  'KDIGO_LN_2024',
  'KDIGO_ANCA_2024',
  'ADA_SOC',
  'KSN_HD',
  'KDIGO2024',
  'KDIGO2022_DM',
  'CLINICAL_OWNER',
  'SOFTWARE',
] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

/** Governance classes (clinical rule governance review, 2026-12-05). */
export const RULE_CATEGORIES = [
  'guideline', // 1 guideline-based recommendation
  'conditional', // 2 conditional clinical recommendation
  'physician_threshold', // 3 physician-configurable clinical threshold
  'software_validation', // 4 software validation rule
  'unsupported', // 5 unsupported: removal or further evidence
] as const;
export type RuleCategory = (typeof RULE_CATEGORIES)[number];

/**
 * approved           part of the reference set approved by the clinical owner
 * reconfirm          approved earlier and retained; runs, but the nephrologist must reconfirm before production
 * requires_approval  new, never approved: does not run for patients (only with the development flag)
 */
export const APPROVAL_STATES = ['approved', 'reconfirm', 'requires_approval'] as const;
export type ApprovalState = (typeof APPROVAL_STATES)[number];

export const ruleKey = z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/);
const key = ruleKey;
export const CKD_STAGES = ['g1', 'g2', 'g3a', 'g3b', 'g4', 'g5'] as const;
export type CkdStage = (typeof CKD_STAGES)[number];

export const governanceSchema = z.strictObject({
  id: key,
  category: z.enum(RULE_CATEGORIES),
  source: z.enum(SOURCE_IDS),
  section: z.string().min(1),
  /** As given in the source; null = not recorded yet (to be verified against the source). */
  evidenceGrade: z.string().min(1).nullable(),
  /** Short paraphrase for the "i" info (not a copy of the guideline text). */
  note: z.string().min(1),
  populations: z.array(z.string().min(1)).min(1),
  exclusions: z.array(z.string().min(1)),
  approver: z.enum(['nephrologist', 'software']),
  approval: z.enum(APPROVAL_STATES),
});
export type Governance = z.infer<typeof governanceSchema>;

export const sourceSchema = z.strictObject({
  title: z.string().min(1),
  citation: z.string().min(1),
  year: z.number().int().min(1990),
  version: z.string().min(1),
});
export type GuidelineSource = z.infer<typeof sourceSchema>;

/** What a result shows next to a number ("i" icon). */
export type RuleSource = {
  ruleId: string;
  sourceId: SourceId;
  guideline: string;
  version: string;
  year: number;
  section: string;
  statement: string;
  evidenceGrade: string | null;
  category: RuleCategory;
  approval: ApprovalState;
};

const range = z
  .strictObject({ min: z.number().positive(), max: z.number().positive() })
  .refine((r) => r.min <= r.max, { message: 'min > max' });

/** An intake answer condition: the value includes one of `anyOf`, or equals `equals` (yes/no). */
export const answerConditionSchema = z.strictObject({ field: z.string().min(1), anyOf: z.array(z.string().min(1)).min(1).optional(), equals: z.boolean().optional() });
export type AnswerCondition = z.infer<typeof answerConditionSchema>;

/** True when the answer meets the condition; an unanswered or "Bilmirəm" field never does. */
export function answerMatches(c: AnswerCondition, answers: Readonly<Record<string, unknown>> | undefined): boolean {
  const v = answers?.[c.field];
  if (c.equals !== undefined) return v === c.equals;
  if (!c.anyOf) return false;
  return Array.isArray(v) ? v.some((x) => typeof x === 'string' && c.anyOf!.includes(x)) : typeof v === 'string' && c.anyOf.includes(v);
}

/** Who a rule applies to: any listed profile, CKD stage filter for the CKD profiles, exclusions. */
export const populationShape = {
  profiles: z.array(key).min(1),
  /** Applies to the ckd/dkd profiles only; null = every stage. */
  ckdStages: z.array(z.enum(CKD_STAGES)).nullable(),
  excludeProfiles: z.array(key),
  excludeCkdStages: z.array(z.enum(CKD_STAGES)),
  /** Every one of these profiles must also be present (a combination, e.g. diabetes + hemodialysis). */
  requireProfiles: z.array(key).optional(),
  /** At least one of these intake answers must hold (e.g. edema or high blood pressure). */
  requireAnswers: z.array(answerConditionSchema).min(1).optional(),
  /** None of these intake answers may hold. */
  excludeAnswers: z.array(answerConditionSchema).min(1).optional(),
};

const perKgRule = z.strictObject({ governance: governanceSchema, ...populationShape, perKg: range });
const mgRule = z.strictObject({ governance: governanceSchema, ...populationShape, maxMg: z.number().positive() });

export const PHOSPHORUS_SOURCES = ['additive', 'animal', 'plant'] as const;
export type PhosphorusSource = (typeof PHOSPHORUS_SOURCES)[number];
export const WARNING_LEVELS = ['strong', 'moderate', 'weak'] as const;
export type WarningLevel = (typeof WARNING_LEVELS)[number];

const fluidRule = z.strictObject({
  governance: governanceSchema,
  ...populationShape,
  parameter: z.enum(['fluid_intake', 'urine_volume']),
  kind: z.enum(['minimum', 'maximum']),
  ml: z.number().int().positive(),
  /** Upper end when the source gives a range (shown, not enforced). */
  upperMl: z.number().int().positive().nullable(),
  /** Questionnaire answers that send the rule to the doctor instead (e.g. edema = volume overload). */
  reviewIfAnswers: z.array(z.strictObject({ field: z.string().min(1), equals: z.union([z.string(), z.boolean()]) })),
  guidance: z.string().min(1).nullable(),
  /** Applies only for these stone types (the intake answer). */
  stoneTypes: z.array(key).min(1).optional(),
  /** Any of these profiles sends the rule to the doctor (e.g. CKD: no automatic fluid advice). */
  reviewIfProfiles: z.array(key).default([]),
});

/** A protein range used only when the clinician prescribes it; VLPD also needs keto-analogues prescribed. */
const prescriptionRange = z.strictObject({
  governance: governanceSchema,
  perKg: z.strictObject({ min: z.number().positive(), max: z.number().positive() }),
  requiresKetoAnalogues: z.boolean().optional(),
});

const guidelinesObject = z.strictObject({
    key: z.literal('nutrition-guidelines'),
    version: z.number().int().positive(),
    status: z.enum(['draft', 'approved']),
    approvedBy: z.string().optional(),
    approvedAt: z.iso.date().optional(),
    note: z.string().optional(),
    sources: z.record(z.enum(SOURCE_IDS), sourceSchema),

    weightBasis: z.strictObject({
      governance: governanceSchema,
      /** HD: the clinician's target (dry) weight. Others: actual weight, capped at the weight for idealBmi. */
      hemodialysis: z.literal('dry_weight'),
      others: z.literal('actual_capped_at_ideal_bmi'),
      idealBmi: z.number().positive(),
    }),
    energy: z.array(z.strictObject({ governance: governanceSchema, ...populationShape, kcalPerKg: range })),
    protein: z.array(
      perKgRule.extend({
        /** Stored only, never the default (e.g. ISRNM simplified range). */
        alternativeRange: z.strictObject({ governance: governanceSchema, perKg: range }).nullable(),
        /** Applied only when a clinician prescribed it (e.g. low protein, very low protein + keto-analogues). */
        prescriptionOnlyRange: z
          .union([prescriptionRange, z.array(prescriptionRange).min(1)])
          .nullable()
          .transform((v) => (v === null ? [] : Array.isArray(v) ? v : [v])),
      }),
    ),
    /** Albumin below the lab range: protein target at the upper end of the approved range. */
    proteinAlbuminLow: z.strictObject({ governance: governanceSchema, use: z.literal('range_max') }).optional(),
    /** Conditional (stone type + metabolic evaluation): shown as guidance, never enforced automatically. */
    animalProtein: z.array(
      perKgRule.extend({
        stoneTypes: z.array(key).min(1).nullable(),
        /** The maximum is checked in menus (not only guidance); never with a kidney profile. */
        enforceMax: z.boolean().default(false),
        /** Applies only when the doctor confirmed one of these stone findings. */
        requireFindings: z.array(z.enum(STONE_FINDINGS)).min(1).optional(),
      }),
    ),
    sodium: z.array(mgRule.extend({ fluidLink: z.string().min(1).nullable(), stoneTypes: z.array(key).min(1).optional() })),
    potassium: z.strictObject({ governance: governanceSchema, ...populationShape, mode: z.literal('monitor') }),
    phosphorus: z.strictObject({
      governance: governanceSchema,
      ...populationShape,
      mode: z.literal('monitor'),
      warningBySource: z.strictObject({ additive: z.enum(WARNING_LEVELS), animal: z.enum(WARNING_LEVELS), plant: z.enum(WARNING_LEVELS) }),
      /** Food category → phosphorus source (food data curation). */
      sourceByCategory: z.strictObject({ governance: governanceSchema, map: z.record(z.string(), z.enum(PHOSPHORUS_SOURCES)) }),
    }),
    /** v1 only: a per-100 g "high potassium food" threshold, never configured; v2 uses named lists (foodChoice). */
    highPotassiumFood: z.strictObject({ governance: governanceSchema, mgPer100g: z.number().positive().nullable() }).optional(),
    calcium: z.array(
      z.strictObject({
        governance: governanceSchema,
        ...populationShape,
        /** Stones only: these stone types (null = not stone-specific). */
        stoneTypes: z.array(key).nullable(),
        mg: range,
      }),
    ),
    fiber: z.strictObject({ governance: governanceSchema, ...populationShape, g: range }),
    carbohydrate: z.strictObject({ governance: governanceSchema, ...populationShape }),

    fluid: z.strictObject({
      neutralProfiles: z.array(key),
      /** These profiles get no app-calculated fluid number: only a clinician's prescription, else intake is tracked. */
      prescriptionOnly: z.strictObject({ governance: governanceSchema, profiles: z.array(key).min(1), sodiumLink: z.string().min(1) }),
      rules: z.array(fluidRule),
      residualUrineFreshness: z.strictObject({ governance: governanceSchema, months: z.number().int().positive() }),
      idwg: z.strictObject({ governance: governanceSchema, alertPercentOfTargetWeight: z.number().positive() }),
      ufRate: z.strictObject({ governance: governanceSchema, alertAboveMlPerHourPerKg: z.number().positive() }),
      aboveTargetWeight: z.strictObject({
        governance: governanceSchema,
        alertAboveKg: z.number().positive(),
        /** How many consecutive sessions make it "sustained"; null = not defined yet (not evaluated). */
        consecutiveSessions: z.number().int().positive().nullable(),
      }),
    }),

    /**
     * Food choice by pathway, as named lists the clinician approves (no numeric food thresholds):
     * `exclude` never enters a menu, `avoid` only with the doctor's review. A recipe follows its
     * strictest ingredient. `when: potassium_high` applies while the latest potassium is above the lab range.
     * `match: all` needs every listed profile (a combination); `prefer` lifts foods out of other rules' `avoid`
     * (never out of `exclude`).
     */
    foodChoice: z
      .array(
        z.strictObject({
          governance: governanceSchema,
          profiles: z.array(key).min(1),
          match: z.enum(['any', 'all']).default('any'),
          when: z.enum(['always', 'potassium_high', 'hba1c_not_below', 'hba1c_below']),
          /** Threshold for the hba1c conditions (%): a fresh HbA1c below it relieves; missing or stale never does. */
          hba1cPercent: z.number().positive().optional(),
          /** Applies only for these stone types (the intake answer). */
          stoneTypes: z.array(key).min(1).optional(),
          /** Applies only when the doctor confirmed one of these stone findings. */
          requireFindings: z.array(z.enum(STONE_FINDINGS)).min(1).optional(),
          /** Never for these profiles (e.g. citrus with a kidney profile). */
          excludeProfiles: z.array(key).default([]),
          /** Applies only when an intake answer includes one of these values (e.g. tacrolimus or cyclosporine). */
          requireAnswers: z.array(answerConditionSchema).min(1).optional(),
          exclude: z.array(key),
          /** Not in generated menus unless the doctor approves; not an absolute contraindication (e.g. pomegranate with CNIs). */
          review: z.array(key).default([]),
          avoid: z.array(key),
          prefer: z.array(key).default([]),
        }),
      )
      .default([]),

    mealValidation: z.strictObject({
      governance: governanceSchema,
      /** Daily total may differ from a target range by this percentage, only for these nutrients. */
      tolerancePercent: z.number().min(0).max(50),
      toleranceAppliesTo: z.array(z.enum(['energy'])),
      /** A max-only limit (sodium, the doctor's K/P limit) is never exceeded. */
      maxLimitsAreHard: z.literal(true),
      requiredMeals: z.array(z.enum(['breakfast', 'lunch', 'dinner', 'snack'])).min(1),
      doctorApproval: z.literal('always'),
      animalProteinCategories: z.array(z.string()).min(1),
      /** Tolerance for a single-value target (min = max), only for these nutrients; never widens a range. */
      pointTolerance: z.strictObject({ governance: governanceSchema, protein: z.number().min(0).max(20) }).optional(),
      /** Diabetes: the most carbohydrate one meal may hold, as a share of the day's total (a hard technical limit). */
      carbohydrateShare: z
        .strictObject({ governance: governanceSchema, profiles: z.array(z.string()).min(1), mainMealMaxPercent: z.number().min(1).max(100), snackMaxPercent: z.number().min(1).max(100) })
        .optional(),
      /** Fat as a share of the day's energy (e.g. GN with high cholesterol: < 30 %). */
      fatShare: z
        .strictObject({ governance: governanceSchema, profiles: z.array(z.string()).min(1), requireAnswers: z.array(answerConditionSchema).min(1).optional(), maxPercent: z.number().min(1).max(100) })
        .optional(),
    }),

    /** Stone-type guidance texts (no numbers enforced): to the patient, or to the doctor as a reminder (e.g. drugs). */
    stoneGuidance: z
      .array(
        z.strictObject({
          governance: governanceSchema,
          /** null = every stone type. */
          stoneTypes: z.array(key).min(1).nullable(),
          audience: z.enum(['patient', 'doctor']),
          text: z.string().min(1),
          /** Applies only when the doctor confirmed one of these stone findings. */
          requireFindings: z.array(z.enum(STONE_FINDINGS)).min(1).optional(),
          /** No personal menu: the doctor assesses first (e.g. primary hyperoxaluria). */
          requiresReview: z.boolean().default(false),
        }),
      )
      .default([]),

    /** General guidance texts by profile (patient / doctor), e.g. transplant food safety. */
    guidance: z
      .array(
        z.strictObject({
          governance: governanceSchema,
          profiles: z.array(key).min(1),
          /** Only for these transplant phases (doctor-set); omitted = every phase. */
          transplantPhases: z.array(z.enum(['early', 'stable', 'dysfunction'])).min(1).optional(),
          /** Only when one of these intake answers holds (e.g. a GN type). */
          requireAnswers: z.array(answerConditionSchema).min(1).optional(),
          audience: z.enum(['patient', 'doctor']),
          text: z.string().min(1),
        }),
      )
      .default([]),

    /** Glomerular disease (KDIGO 2021 Chapter 1): protein by proteinuria and eGFR, energy, obesity. */
    glomerular: z
      .strictObject({
        governance: governanceSchema,
        /** Nephrotic-range proteinuria: protein/creatinine ratio at or above this (mg/g). */
        nephroticPcrMgPerG: z.number().positive(),
        /** Stages counted as eGFR < 60. */
        lowGfrStages: z.array(z.enum(CKD_STAGES)).min(1),
        /** Nephrotic, eGFR ≥ 60: range per kg plus the measured protein loss (g/g ≈ g/day), at most addBackMaxG. */
        nephroticProtein: z.strictObject({ governance: governanceSchema, perKg: range, addBackMaxG: z.number().positive() }),
        /** Nephrotic, eGFR < 60. */
        lowGfrProtein: z.strictObject({ governance: governanceSchema, perKg: range }),
        /** No protein alternative below this per kg is offered. */
        minProteinPerKg: z.strictObject({ governance: governanceSchema, perKg: z.number().positive() }),
        energy: z.strictObject({ governance: governanceSchema, kcalPerKg: range, lowGfrKcalPerKg: range }),
        /** BMI at or above: energy per kg of the weight basis (already capped at the ideal BMI). */
        obesity: z.strictObject({ governance: governanceSchema, bmiAtLeast: z.number().positive(), kcalPerKg: range }),
      })
      .optional(),

    /** Kidney transplant: phase handling (the doctor sets the phase; the app never moves a patient on its own). */
    transplant: z
      .strictObject({
        governance: governanceSchema,
        /** After this many months from the transplant date the doctor is asked to reconfirm an "early" phase. */
        earlyReconfirmMonths: z.number().int().positive(),
        /** Early phase: literature orientation shown to the doctor only, never enforced. */
        earlyReference: z.strictObject({ governance: governanceSchema, proteinPerKg: range, energyKcalPerKg: range }),
      })
      .optional(),

    /** 24-h urine panel: reference limits the app uses only to SUGGEST a finding; the doctor confirms. */
    urinePanel: z
      .strictObject({
        governance: governanceSchema,
        /** The doctor records confirmed findings and conditions (enteric hyperoxaluria, HPT, RTA, UTI...). */
        findingsGovernance: governanceSchema,
        thresholds: z.array(
          z.strictObject({
            finding: z.enum(STONE_FINDINGS),
            parameter: z.enum(STONE_URINE_PARAMETERS).exclude(['volumeMl', 'ph']),
            direction: z.enum(['above', 'below']),
            value: z.union([z.number().positive(), z.strictObject({ female: z.number().positive(), male: z.number().positive() })]),
          }),
        ),
      })
      .optional(),

    /** Rules that live elsewhere (registry only), e.g. lab freshness in packages/domain/src/lab-dates.ts. */
    externalRules: z.array(z.strictObject({ governance: governanceSchema, location: z.string().min(1), value: z.string().min(1) })),
});
export type NutritionGuidelines = z.infer<typeof guidelinesObject>;

export const nutritionGuidelinesSchema = guidelinesObject
  .refine((d) => d.status === 'draft' || (d.approvedBy && d.approvedAt), {
    message: 'approved guidelines need approvedBy and approvedAt',
    path: ['status'],
  })
  .superRefine((d, ctx) => {
    const ids = allGovernance(d).map((g) => g.id);
    const dup = ids.find((id, i) => ids.indexOf(id) !== i);
    if (dup) ctx.addIssue({ code: 'custom', message: `duplicate rule id ${dup}`, path: ['governance'] });
  });

/** Every governance record in the file: the rule registry. */
export function allGovernance(g: NutritionGuidelines): Governance[] {
  const out: Governance[] = [g.weightBasis.governance];
  for (const r of g.energy) out.push(r.governance);
  for (const r of g.protein) {
    out.push(r.governance);
    if (r.alternativeRange) out.push(r.alternativeRange.governance);
    for (const p of r.prescriptionOnlyRange) out.push(p.governance);
  }
  if (g.proteinAlbuminLow) out.push(g.proteinAlbuminLow.governance);
  for (const r of g.animalProtein) out.push(r.governance);
  for (const r of g.sodium) out.push(r.governance);
  out.push(g.potassium.governance, g.phosphorus.governance, g.phosphorus.sourceByCategory.governance);
  if (g.highPotassiumFood) out.push(g.highPotassiumFood.governance);
  for (const r of g.calcium) out.push(r.governance);
  out.push(g.fiber.governance, g.carbohydrate.governance);
  out.push(g.fluid.prescriptionOnly.governance, g.fluid.residualUrineFreshness.governance, g.fluid.idwg.governance, g.fluid.ufRate.governance, g.fluid.aboveTargetWeight.governance);
  for (const r of g.fluid.rules) out.push(r.governance);
  for (const r of g.foodChoice) out.push(r.governance);
  out.push(g.mealValidation.governance);
  if (g.mealValidation.pointTolerance) out.push(g.mealValidation.pointTolerance.governance);
  if (g.mealValidation.carbohydrateShare) out.push(g.mealValidation.carbohydrateShare.governance);
  if (g.mealValidation.fatShare) out.push(g.mealValidation.fatShare.governance);
  if (g.glomerular) {
    const x = g.glomerular;
    out.push(x.governance, x.nephroticProtein.governance, x.lowGfrProtein.governance, x.minProteinPerKg.governance, x.energy.governance, x.obesity.governance);
  }
  for (const r of g.stoneGuidance) out.push(r.governance);
  if (g.urinePanel) out.push(g.urinePanel.governance, g.urinePanel.findingsGovernance);
  for (const r of g.guidance) out.push(r.governance);
  if (g.transplant) out.push(g.transplant.governance, g.transplant.earlyReference.governance);
  for (const r of g.externalRules) out.push(r.governance);
  return out;
}

/** A rule that awaits approval runs only with the development flag (CLAUDE.md §7: draft never runs for patients). */
export function ruleRuns(g: Governance, allowUnapproved: boolean): boolean {
  return g.approval !== 'requires_approval' || allowUnapproved;
}

export function describeRule(sources: Partial<Record<SourceId, GuidelineSource>>, g: Governance): RuleSource {
  const s = sources[g.source];
  // The schemas check every governance source exists; reaching this is a content bug.
  if (!s) throw new Error(`rule ${g.id}: source ${g.source} is not listed`);
  return {
    ruleId: g.id,
    sourceId: g.source,
    guideline: s.title,
    version: s.version,
    year: s.year,
    section: g.section,
    statement: g.note,
    evidenceGrade: g.evidenceGrade,
    category: g.category,
    approval: g.approval,
  };
}

export type PatientPopulation = { profiles: string[]; ckdStage: CkdStage | null; answers?: Readonly<Record<string, unknown>> };

/**
 * match: the rule applies · no: it does not · needs_stage: a CKD profile without a known stage
 * (the rule might apply: report missing data, never guess the stage).
 */
export function matchPopulation(
  rule: { profiles: string[]; ckdStages: CkdStage[] | null; excludeProfiles: string[]; excludeCkdStages: CkdStage[]; requireProfiles?: string[]; requireAnswers?: AnswerCondition[]; excludeAnswers?: AnswerCondition[] },
  p: PatientPopulation,
): 'match' | 'no' | 'needs_stage' {
  const has = (x: string) => p.profiles.includes(x);
  if (rule.excludeProfiles.some(has)) return 'no';
  if (rule.requireProfiles && !rule.requireProfiles.every(has)) return 'no';
  if (rule.requireAnswers && !rule.requireAnswers.some((c) => answerMatches(c, p.answers))) return 'no';
  if (rule.excludeAnswers?.some((c) => answerMatches(c, p.answers))) return 'no';
  const ckdLike = has('ckd') || has('dkd');
  if (ckdLike && rule.excludeCkdStages.length > 0) {
    if (p.ckdStage === null) return 'needs_stage';
    if (rule.excludeCkdStages.includes(p.ckdStage)) return 'no';
  }
  const matched = rule.profiles.filter(has);
  if (matched.length === 0) return 'no';
  // Stage filter only for the CKD profiles; any other matched profile qualifies on its own.
  if (rule.ckdStages === null || matched.some((m) => m !== 'ckd' && m !== 'dkd')) return 'match';
  if (p.ckdStage === null) return 'needs_stage';
  return rule.ckdStages.includes(p.ckdStage) ? 'match' : 'no';
}

/**
 * Phosphorus source of a food (KDIGO 2017 4.1.8): additive > animal > plant by absorption,
 * with its warning level. null when the category is not mapped or the mapping is not approved.
 */
export function phosphorusSourceOf(
  g: NutritionGuidelines,
  category: string,
  allowUnapproved: boolean,
): { source: PhosphorusSource; warning: WarningLevel; rule: RuleSource } | null {
  const m = g.phosphorus.sourceByCategory;
  if (!ruleRuns(m.governance, allowUnapproved)) return null;
  const source = m.map[category];
  if (!source) return null;
  return { source, warning: g.phosphorus.warningBySource[source], rule: describeRule(g.sources, m.governance) };
}

/** Intake fields any rule condition reads (requireAnswers / excludeAnswers): only these leave the questionnaire. */
export function ruleAnswerFields(g: NutritionGuidelines): string[] {
  const out = new Set<string>();
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (x === null || typeof x !== 'object') return;
    for (const [k, v] of Object.entries(x)) {
      if ((k === 'requireAnswers' || k === 'excludeAnswers') && Array.isArray(v)) for (const c of v) out.add((c as AnswerCondition).field);
      else walk(v);
    }
  };
  walk(g);
  return [...out].sort();
}
