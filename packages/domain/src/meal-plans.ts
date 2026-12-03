import { z } from 'zod';
import type { FoodCategory, FoodNutrient } from './foods.js';
import type { NutrientTarget } from './rules/nutrients.js';

// 7-day meal plans (CLAUDE.md §10, §11). The LLM proposes only references to verified
// foods / approved recipes and amounts; every number shown is recalculated here from the
// database, and the plan is validated against the approved targets independently of the LLM.

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

/** Technical sanity bounds on a single item (reject malformed output), not clinical portions. */
export const PORTION_BOUNDS = { servings: { min: 0.25, max: 3 }, grams: { min: 5, max: 600 } } as const;

export const catalogRefSchema = z.string().regex(/^(recipe|food):[a-z][a-z0-9_]*$/);
const ref = catalogRefSchema;

/** Recipe in servings, food in grams, within the technical bounds. Shared by plans and the diary. */
export function checkPortion(i: { ref: string; amount: number; unit: 'serving' | 'g' }, ctx: z.RefinementCtx) {
  const isRecipe = i.ref.startsWith('recipe:');
  if (isRecipe !== (i.unit === 'serving')) ctx.addIssue({ code: 'custom', path: ['unit'], message: 'Resept porsiya ilə, qida qramla' });
  const b = i.unit === 'serving' ? PORTION_BOUNDS.servings : PORTION_BOUNDS.grams;
  if (i.amount < b.min || i.amount > b.max) ctx.addIssue({ code: 'custom', path: ['amount'], message: `Miqdar ${b.min}–${b.max} arasında olmalıdır` });
}
const itemSchema = z.strictObject({ ref, amount: z.number().positive(), unit: z.enum(['serving', 'g']) }).superRefine(checkPortion);

/** Schema of the LLM output (CLAUDE.md §10). Version it with MEAL_PLAN_SCHEMA_VERSION. */
export const aiMealPlanSchema = z.strictObject({
  language: z.enum(['az', 'ru', 'en']),
  days: z
    .array(
      z.strictObject({
        day: z.number().int().min(1).max(7),
        meals: z
          .array(
            z.strictObject({
              meal_type: z.enum(MEAL_TYPES),
              items: z.array(itemSchema).min(1).max(8),
              preparation_note: z.string().max(300),
            }),
          )
          .min(1)
          .max(6),
      }),
    )
    .length(7),
});
export type AiMealPlan = z.infer<typeof aiMealPlanSchema>;
export const MEAL_PLAN_SCHEMA_VERSION = 1;

/** JSON Schema sent to the model as the structured-output format (kept in sync with the Zod schema above). */
export const AI_MEAL_PLAN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['language', 'days'],
  properties: {
    language: { type: 'string', enum: ['az', 'ru', 'en'] },
    days: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['day', 'meals'],
        properties: {
          day: { type: 'integer' },
          meals: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['meal_type', 'items', 'preparation_note'],
              properties: {
                meal_type: { type: 'string', enum: [...MEAL_TYPES] },
                preparation_note: { type: 'string' },
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['ref', 'amount', 'unit'],
                    properties: {
                      ref: { type: 'string' },
                      amount: { type: 'number' },
                      unit: { type: 'string', enum: ['serving', 'g'] },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
} as const;

export const mealValidationRulesetSchema = z.strictObject({
  key: z.literal('meal-validation'),
  version: z.number().int().positive(),
  status: z.enum(['draft', 'approved']),
  approvedBy: z.string().optional(),
  approvedAt: z.iso.date().optional(),
  note: z.string().optional(),
  /** Daily total may differ from a target range by this percentage (both ends). */
  tolerancePercent: z.number().min(0).max(50),
  /** A "max only" limit (sodium, the doctor's K/P limit) is never exceeded. */
  maxLimitsAreHard: z.literal(true),
  requiredMeals: z.array(z.enum(MEAL_TYPES)).min(1),
  /** Every plan goes to the doctor before the patient sees it. */
  doctorApproval: z.literal('always'),
  animalProteinCategories: z.array(z.string()).min(1),
});
export type MealValidationRuleset = z.infer<typeof mealValidationRulesetSchema>;

/** Nutrients the validator sums per day. */
export const PLAN_NUTRIENTS = ['energy_kcal', 'protein_g', 'carbohydrate_g', 'fat_g', 'sodium_mg', 'potassium_mg', 'phosphorus_mg', 'calcium_mg'] as const satisfies readonly FoodNutrient[];
export type PlanNutrient = (typeof PLAN_NUTRIENTS)[number] | 'animal_protein_g';
export type PlanValues = Record<PlanNutrient, number | null>;

/** What a reference resolves to; values per serving (recipe) or per 100 g (food). */
export type CatalogEntry = {
  ref: string;
  kind: 'recipe' | 'food';
  /** Approved recipe / verified food: only these may appear in a plan. */
  usable: boolean;
  names: { az: string; ru: string; en: string };
  category: string;
  /** Per serving (recipe) or per 100 g (food); null = unknown. */
  values: PlanValues;
};

export type PlanFinding = {
  severity: 'fail' | 'review' | 'incomplete' | 'info';
  code:
    | 'unknown_ref'
    | 'unusable_ref'
    | 'structure'
    | 'above_max'
    | 'below_min'
    | 'out_of_range'
    | 'unknown_value'
    | 'target_not_checked'
    | 'allergies_free_text'
    | 'salt_not_counted';
  day?: number;
  nutrient?: PlanNutrient;
  value?: number;
  limit?: { min: number | null; max: number | null };
  ref?: string;
  message: string;
};

export type MealPlanOutcome = 'passed' | 'failed' | 'requires_review' | 'incomplete_data';

export type DayTotals = { day: number; totals: PlanValues };

const TARGET_TO_PLAN: Partial<Record<NutrientTarget['nutrient'], PlanNutrient>> = {
  energy: 'energy_kcal',
  protein: 'protein_g',
  animal_protein: 'animal_protein_g',
  sodium: 'sodium_mg',
  potassium: 'potassium_mg',
  phosphorus: 'phosphorus_mg',
  calcium: 'calcium_mg',
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const emptyValues = (): PlanValues => ({
  energy_kcal: 0, protein_g: 0, carbohydrate_g: 0, fat_g: 0, sodium_mg: 0, potassium_mg: 0, phosphorus_mg: 0, calcium_mg: 0, animal_protein_g: 0,
});
/** Every key of PlanValues. */
export const PLAN_VALUE_KEYS: readonly PlanNutrient[] = [...PLAN_NUTRIENTS, 'animal_protein_g'];
const PLAN_KEYS = PLAN_VALUE_KEYS;

/** Multiplier of an item against its catalog values. */
const factor = (unit: 'serving' | 'g', amount: number) => (unit === 'serving' ? amount : amount / 100);

/** Daily totals recalculated from the database (an unknown value makes the day's total unknown). */
export function computeDayTotals(plan: AiMealPlan, catalog: Map<string, CatalogEntry>): DayTotals[] {
  return [...plan.days]
    .sort((a, b) => a.day - b.day)
    .map((d) => {
      const totals: PlanValues = emptyValues();
      for (const m of d.meals) {
        for (const i of m.items) {
          const e = catalog.get(i.ref);
          for (const k of PLAN_KEYS) {
            const cur = totals[k];
            const v = e?.values[k];
            totals[k] = cur === null || v === null || v === undefined ? null : cur + v * factor(i.unit, i.amount);
          }
        }
      }
      for (const k of PLAN_KEYS) {
        const v = totals[k];
        if (v !== null) totals[k] = round1(v);
      }
      return { day: d.day, totals };
    });
}

/** Before calling the LLM: a plan is generated only when the targets allow it (CLAUDE.md §7, §10). */
export function planGenerationBlock(targets: { status: string; targets: NutrientTarget[] }): string | null {
  if (targets.status !== 'ready') return `targets_${targets.status}`;
  if (targets.targets.some((t) => t.status === 'requires_clinician_review')) return 'targets_require_doctor';
  return null;
}

/**
 * Menu Validation Engine (CLAUDE.md §11). Independent of the LLM; tolerances come from the
 * approved ruleset. Outcome: any fail → failed; else any incomplete → incomplete_data;
 * else any review → requires_review; else passed.
 */
export function validateMealPlan(
  plan: AiMealPlan,
  catalog: Map<string, CatalogEntry>,
  targets: NutrientTarget[],
  ruleset: MealValidationRuleset,
  ctx: { allergiesText: string | null },
): { outcome: MealPlanOutcome; findings: PlanFinding[]; days: DayTotals[] } {
  const findings: PlanFinding[] = [];

  // Structure: days 1..7 once each, required meals present.
  const dayNumbers = plan.days.map((d) => d.day).sort((a, b) => a - b);
  if (dayNumbers.join(',') !== '1,2,3,4,5,6,7') {
    findings.push({ severity: 'fail', code: 'structure', message: 'Günlər 1-dən 7-yə qədər bir dəfə olmalıdır.' });
  }
  for (const d of plan.days) {
    for (const meal of ruleset.requiredMeals) {
      if (!d.meals.some((m) => m.meal_type === meal)) {
        findings.push({ severity: 'fail', code: 'structure', day: d.day, message: `${d.day}-ci gün: ${meal} yoxdur.` });
      }
    }
  }

  // Only verified foods / approved recipes.
  const seen = new Set<string>();
  for (const d of plan.days) {
    for (const m of d.meals) {
      for (const i of m.items) {
        if (seen.has(i.ref)) continue;
        seen.add(i.ref);
        const e = catalog.get(i.ref);
        if (!e) findings.push({ severity: 'fail', code: 'unknown_ref', ref: i.ref, message: `Bazada olmayan: ${i.ref}` });
        else if (!e.usable) findings.push({ severity: 'fail', code: 'unusable_ref', ref: i.ref, message: `Təsdiqlənməmiş: ${i.ref}` });
      }
    }
  }

  const days = computeDayTotals(plan, catalog);
  const t = ruleset.tolerancePercent / 100;

  for (const target of targets) {
    const n = TARGET_TO_PLAN[target.nutrient];
    if (!n) continue; // carbohydrate: guidance only
    if (target.status === 'incomplete_data' || target.status === 'requires_clinician_review') {
      findings.push({ severity: 'review', code: 'target_not_checked', nutrient: n, message: target.reason ?? 'Hədəf yoxlanmadı.' });
      continue;
    }
    if (target.status !== 'ready' && target.status !== 'prescribed') continue;
    for (const { day, totals } of days) {
      const v = totals[n];
      if (v === null) {
        findings.push({ severity: 'incomplete', code: 'unknown_value', day, nutrient: n, message: `${day}-ci gün: ${n} dəyəri bəzi qidalarda məlum deyil.` });
        continue;
      }
      const limit = { min: target.min, max: target.max };
      if (target.min === null && target.max !== null) {
        if (v > target.max) findings.push({ severity: 'fail', code: 'above_max', day, nutrient: n, value: v, limit, message: `${day}-ci gün: ${n} ${v} > ${target.max}` });
      } else if (target.min !== null && target.max !== null) {
        const lo = target.min * (1 - t);
        const hi = target.max * (1 + t);
        if (v < lo || v > hi) findings.push({ severity: 'fail', code: 'out_of_range', day, nutrient: n, value: v, limit, message: `${day}-ci gün: ${n} ${v}, icazə ${round1(lo)}–${round1(hi)}` });
      } else if (target.min !== null && v < target.min * (1 - t)) {
        findings.push({ severity: 'fail', code: 'below_min', day, nutrient: n, value: v, limit, message: `${day}-ci gün: ${n} ${v} < ${target.min}` });
      }
    }
  }

  if (ctx.allergiesText) {
    findings.push({ severity: 'review', code: 'allergies_free_text', message: 'Allergiyalar sərbəst mətndir, avtomatik yoxlanmır; həkim yoxlamalıdır.' });
  }
  if (targets.some((x) => x.nutrient === 'sodium')) {
    findings.push({ severity: 'info', code: 'salt_not_counted', nutrient: 'sodium_mg', message: 'Reseptlərə əlavə edilən duz natriuma daxil deyil.' });
  }

  const has = (s: PlanFinding['severity']) => findings.some((f) => f.severity === s);
  const outcome: MealPlanOutcome = has('fail') ? 'failed' : has('incomplete') ? 'incomplete_data' : has('review') ? 'requires_review' : 'passed';
  return { outcome, findings, days };
}

/** Animal protein of a recipe: protein of ingredients in the configured animal categories. */
export function isAnimalCategory(ruleset: MealValidationRuleset, category: FoodCategory | string) {
  return ruleset.animalProteinCategories.includes(category);
}

/** Doctor's decision on a generated plan. */
export const mealPlanReviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(500).optional(),
});
export type MealPlanReviewInput = z.infer<typeof mealPlanReviewSchema>;
