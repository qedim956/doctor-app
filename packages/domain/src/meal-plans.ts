import { z } from 'zod';
import type { FoodCategory, FoodNutrient } from './foods.js';
import type { NutrientTarget } from './rules/nutrients.js';
import { answerMatches, type NutritionGuidelines, ruleRuns } from './rules/guidelines.js';
import { msg } from './text.js';
import { choiceFor, type FoodChoice } from './rules/food-choice.js';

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
  if (isRecipe !== (i.unit === 'serving')) ctx.addIssue({ code: 'custom', path: ['unit'], message: msg('plan_unit') });
  const b = i.unit === 'serving' ? PORTION_BOUNDS.servings : PORTION_BOUNDS.grams;
  if (i.amount < b.min || i.amount > b.max) ctx.addIssue({ code: 'custom', path: ['amount'], message: msg('plan_amount_range', { min: b.min, max: b.max }) });
}
const itemSchema = z.strictObject({ ref, amount: z.number().positive(), unit: z.enum(['serving', 'g']) }).superRefine(checkPortion);

/** Dish photo kinds the model picks from; the app maps each to a checked photo (decoration only). */
export const MEAL_PHOTOS = ['soup', 'stew', 'grilled_meat', 'chicken', 'fish', 'dolma', 'porridge', 'eggs', 'salad', 'vegetables', 'fruit', 'dairy'] as const;
export type MealPhoto = (typeof MEAL_PHOTOS)[number];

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
              dish_name: z.string().trim().min(1).max(80),
              photo: z.enum(MEAL_PHOTOS),
              items: z.array(itemSchema).min(1).max(8),
              steps: z.array(z.string().trim().min(1).max(200)).max(8),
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
export const MEAL_PLAN_SCHEMA_VERSION = 3;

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
              required: ['meal_type', 'dish_name', 'photo', 'items', 'steps', 'preparation_note'],
              properties: {
                meal_type: { type: 'string', enum: [...MEAL_TYPES] },
                dish_name: { type: 'string' },
                photo: { type: 'string', enum: [...MEAL_PHOTOS] },
                steps: { type: 'array', items: { type: 'string' } },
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

/** Menu validation section of the clinical reference (content/rules/nutrition-guidelines.v*.json) + its version. */
export type MealValidationRuleset = NutritionGuidelines['mealValidation'] & { key: 'nutrition-guidelines'; version: number };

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
  /** Food keys inside: the food itself, or the recipe's ingredients (for food-choice rules). */
  foodKeys: string[];
  /**
   * Water per unit (g per 100 g of a food; 1 g = 1 mL) for the fluid count (K14, owner 2026-12-20).
   * Foods only: a recipe's water changes with cooking and is unknown (CLAUDE.md §9). Absent/null = unknown.
   */
  waterPer100g?: number | null;
  /** Raw foods to buy per unit (per gram of a food, per serving of a recipe); absent = unknown. */
  buy?: ShoppingLine[];
};

/** One line of a shopping list: a verified food and its raw weight. */
export type ShoppingLine = { key: string; names: { az: string; ru: string; en: string }; grams: number };

/** Sum the raw foods of the given items into one list, heaviest first (grams rounded up). */
export function shoppingList(items: ReadonlyArray<{ buy?: readonly ShoppingLine[] }>): ShoppingLine[] {
  const by = new Map<string, ShoppingLine>();
  for (const it of items) for (const l of it.buy ?? []) {
    const cur = by.get(l.key);
    by.set(l.key, { key: l.key, names: l.names, grams: (cur?.grams ?? 0) + l.grams });
  }
  return [...by.values()].map((l) => ({ ...l, grams: Math.ceil(l.grams) })).sort((a, b) => b.grams - a.grams || a.key.localeCompare(b.key));
}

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
    | 'salt_not_counted'
    | 'food_excluded'
    | 'food_avoid'
    | 'food_review'
    | 'unknown_dish'
    | 'dish_meal_type'
    | 'variety'
    | 'bread_limit'
    | 'protein_repeat'
    | 'snack_repeat'
    | 'carb_share'
    | 'fat_share';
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
export function planGenerationBlock(targets: { status: string; targets: NutrientTarget[]; stoneGuidance?: ReadonlyArray<{ requiresReview: boolean }> }): string | null {
  if (targets.status !== 'ready') return `targets_${targets.status}`;
  // e.g. primary hyperoxaluria: no personal menu until the doctor assesses (stone guidance `requiresReview`).
  if (targets.stoneGuidance?.some((x) => x.requiresReview)) return 'targets_require_doctor';
  if (targets.targets.some((t) => t.status === 'requires_clinician_review')) return 'targets_require_doctor';
  // High K/P lab without the clinician's individual limit: the doctor sets the limit first.
  if (targets.targets.some((t) => t.status === 'monitoring' && t.alert === 'lab_high')) return 'targets_require_doctor';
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
  ctx: { allergiesText: string | null; foodChoice?: FoodChoice; extraFindings?: PlanFinding[]; profiles?: readonly string[]; answers?: Readonly<Record<string, unknown>>; allowUnapproved?: boolean },
): { outcome: MealPlanOutcome; findings: PlanFinding[]; days: DayTotals[] } {
  const findings: PlanFinding[] = [...(ctx.extraFindings ?? [])];

  // Structure: days 1..7 once each, required meals present.
  const dayNumbers = plan.days.map((d) => d.day).sort((a, b) => a - b);
  if (dayNumbers.join(',') !== '1,2,3,4,5,6,7') {
    findings.push({ severity: 'fail', code: 'structure', message: msg('finding_days') });
  }
  for (const d of plan.days) {
    for (const meal of ruleset.requiredMeals) {
      if (!d.meals.some((m) => m.meal_type === meal)) {
        findings.push({ severity: 'fail', code: 'structure', day: d.day, message: msg('finding_meal_missing', { day: d.day, meal }) });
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
        else if (!e.usable) findings.push({ severity: 'fail', code: 'unusable_ref', ref: i.ref, message: msg('finding_unapproved', { ref: i.ref }) });
      }
    }
  }

  const days = computeDayTotals(plan, catalog);
  // Tolerance only where the reference allows it (energy); never for K, P, Na, fluid or other safety limits.
  const tol = (n: NutrientTarget['nutrient']) => ((ruleset.toleranceAppliesTo as readonly string[]).includes(n) ? ruleset.tolerancePercent / 100 : 0);
  // A single-value protein target (e.g. 0.8 g/kg) cannot be hit exactly: approved ±% for the check only, the target stays.
  const point = ruleset.pointTolerance && ruleRuns(ruleset.pointTolerance.governance, ctx.allowUnapproved ?? false) ? ruleset.pointTolerance : null;
  const tolFor = (target: NutrientTarget) =>
    point && target.nutrient === 'protein' && target.min !== null && target.min === target.max ? point.protein / 100 : tol(target.nutrient);

  for (const target of targets) {
    const n = TARGET_TO_PLAN[target.nutrient];
    if (!n) continue; // carbohydrate: guidance only
    if (target.status === 'incomplete_data' || target.status === 'requires_clinician_review') {
      findings.push({ severity: 'review', code: 'target_not_checked', nutrient: n, message: target.reason ?? msg('finding_target_unchecked') });
      continue;
    }
    if (target.status !== 'ready' && target.status !== 'prescribed') continue;
    const t = tolFor(target);
    for (const { day, totals } of days) {
      const v = totals[n];
      if (v === null) {
        findings.push({ severity: 'incomplete', code: 'unknown_value', day, nutrient: n, message: msg('finding_unknown_value', { day, nutrient: n }) });
        continue;
      }
      const limit = { min: target.min, max: target.max };
      if (target.min === null && target.max !== null) {
        if (v > target.max) findings.push({ severity: 'fail', code: 'above_max', day, nutrient: n, value: v, limit, message: msg('finding_above_max', { day, nutrient: n, value: v, max: target.max }) });
      } else if (target.min !== null && target.max !== null) {
        const lo = target.min * (1 - t);
        const hi = target.max * (1 + t);
        if (v < lo || v > hi) findings.push({ severity: 'fail', code: 'out_of_range', day, nutrient: n, value: v, limit, message: msg('finding_out_of_range', { day, nutrient: n, value: v, lo: round1(lo), hi: round1(hi) }) });
      } else if (target.min !== null && v < target.min * (1 - t)) {
        findings.push({ severity: 'fail', code: 'below_min', day, nutrient: n, value: v, limit, message: msg('finding_below_min', { day, nutrient: n, value: v, min: target.min }) });
      }
    }
  }

  // Diabetes: carbohydrate spread over the day's meals (share of the day's own total; no fixed daily target exists).
  const share = ruleset.carbohydrateShare;
  if (share && ruleRuns(share.governance, ctx.allowUnapproved ?? false) && share.profiles.some((p) => ctx.profiles?.includes(p))) {
    for (const d of plan.days) {
      const carbs = d.meals.map((m) => ({
        type: m.meal_type,
        g: m.items.reduce<number | null>((s, i) => {
          const v = catalog.get(i.ref)?.values.carbohydrate_g;
          return s === null || v === null || v === undefined ? null : s + v * factor(i.unit, i.amount);
        }, 0),
      }));
      if (carbs.some((c) => c.g === null)) continue; // unknown values are reported above per day
      const total = carbs.reduce((s, c) => s + (c.g ?? 0), 0);
      if (total <= 0) continue;
      for (const c of carbs) {
        const max = c.type === 'snack' ? share.snackMaxPercent : share.mainMealMaxPercent;
        const pct = round1(((c.g ?? 0) / total) * 100);
        if (pct > max) findings.push({ severity: 'fail', code: 'carb_share', day: d.day, nutrient: 'carbohydrate_g', message: msg('finding_carb_share', { day: d.day, meal: c.type, pct, max }) });
      }
    }
  }

  // Fat share of the day's energy (e.g. GN with high cholesterol, KDIGO 2021 PP 1.14.5).
  const fat = ruleset.fatShare;
  if (fat && ruleRuns(fat.governance, ctx.allowUnapproved ?? false) && fat.profiles.some((p) => ctx.profiles?.includes(p)) && (!fat.requireAnswers || fat.requireAnswers.some((c) => answerMatches(c, ctx.answers)))) {
    for (const d of plan.days) {
      const sum = (k: 'fat_g' | 'energy_kcal') =>
        d.meals.flatMap((m) => m.items).reduce<number | null>((s, i) => {
          const v = catalog.get(i.ref)?.values[k];
          return s === null || v === null || v === undefined ? null : s + v * factor(i.unit, i.amount);
        }, 0);
      const f = sum('fat_g');
      const e = sum('energy_kcal');
      if (f === null || e === null || e <= 0) continue; // unknown values are reported above per day
      const pct = round1(((f * 9) / e) * 100);
      if (pct > fat.maxPercent) findings.push({ severity: 'fail', code: 'fat_share', day: d.day, nutrient: 'fat_g', message: msg('finding_fat_share', { day: d.day, pct, max: fat.maxPercent }) });
    }
  }

  if (ctx.foodChoice) {
    const refs = new Set(plan.days.flatMap((d) => d.meals.flatMap((m) => m.items.map((i) => i.ref))));
    for (const ref of refs) {
      const e = catalog.get(ref);
      const c = e ? choiceFor(e, ctx.foodChoice) : null;
      if (c?.action === 'exclude') findings.push({ severity: 'fail', code: 'food_excluded', ref, message: msg('finding_food_excluded', { ref, rules: c.ruleIds.join(', ') }) });
      else if (c?.action === 'review') findings.push({ severity: 'review', code: 'food_review', ref, message: msg('finding_food_review', { ref, rules: c.ruleIds.join(', ') }) });
      else if (c?.action === 'avoid') findings.push({ severity: 'review', code: 'food_avoid', ref, message: msg('finding_food_avoid', { ref, rules: c.ruleIds.join(', ') }) });
    }
  }
  if (ctx.allergiesText) {
    findings.push({ severity: 'review', code: 'allergies_free_text', message: msg('finding_allergies') });
  }
  if (targets.some((x) => x.nutrient === 'sodium')) {
    findings.push({ severity: 'info', code: 'salt_not_counted', nutrient: 'sodium_mg', message: msg('finding_salt') });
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

/**
 * Patient swaps one dish of an approved plan (decision 2026-12-19): only doctor-reviewed dishes,
 * the whole plan is validated again, the doctor sees every swap; no new approval.
 */
export const mealSwapSchema = z.strictObject({
  day: z.number().int().min(1).max(7),
  /** Position of the meal within the day, as listed. */
  mealIndex: z.number().int().min(0).max(5),
  dishId: z.string().regex(/^[a-z]+\.[a-z0-9_]+$/),
});
export type MealSwapInput = z.infer<typeof mealSwapSchema>;
/** How many alternatives the app offers for one meal (UI limit). */
export const MEAL_SWAP_MAX_OPTIONS = 8;
