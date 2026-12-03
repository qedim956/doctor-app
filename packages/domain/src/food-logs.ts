import { z } from 'zod';
import { catalogRefSchema, checkPortion, MEAL_TYPES, type PlanNutrient, type PlanValues } from './meal-plans.js';
import type { NutrientTarget } from './rules/nutrients.js';

// Food diary (CLAUDE.md §12): what the patient ate, from verified foods and approved recipes.
// Values are taken from the database when the entry is written; unknown stays unknown.

export const FOOD_LOG_SOURCES = ['manual', 'plan'] as const;
export type FoodLogSource = (typeof FOOD_LOG_SOURCES)[number];

export const createFoodLogSchema = z
  .object({
    ref: catalogRefSchema,
    amount: z.number({ error: 'Miqdarı yazın' }).positive('Miqdar müsbət olmalıdır'),
    unit: z.enum(['serving', 'g']),
    mealType: z.enum(MEAL_TYPES),
    /** When eaten; default now. */
    eatenAt: z.iso.datetime().optional(),
    source: z.enum(FOOD_LOG_SOURCES).default('manual'),
    /** The approved plan the item came from, when source = plan. */
    planId: z.uuid().optional(),
  })
  .superRefine(checkPortion);
export type CreateFoodLogInput = z.input<typeof createFoodLogSchema>;
export type ParsedFoodLogInput = z.output<typeof createFoodLogSchema>;

export const FOOD_LOG_DAY_NUTRIENTS = ['energy', 'protein', 'animal_protein', 'sodium', 'potassium', 'phosphorus', 'calcium'] as const;
type DiaryNutrient = (typeof FOOD_LOG_DAY_NUTRIENTS)[number];
const isDiaryNutrient = (n: string): n is DiaryNutrient => FOOD_LOG_DAY_NUTRIENTS.some((x) => x === n);
const TARGET_KEY: Record<DiaryNutrient, PlanNutrient> = {
  energy: 'energy_kcal',
  protein: 'protein_g',
  animal_protein: 'animal_protein_g',
  sodium: 'sodium_mg',
  potassium: 'potassium_mg',
  phosphorus: 'phosphorus_mg',
  calcium: 'calcium_mg',
};

export type DiaryProgress = {
  nutrient: NutrientTarget['nutrient'];
  unit: NutrientTarget['unit'];
  /** Eaten so far; null when an entry's value is unknown. */
  eaten: number | null;
  min: number | null;
  max: number | null;
  /** above: past a max limit. Below a minimum is not flagged during the day. */
  state: 'ok' | 'above' | 'unknown';
};

/** Day totals of the diary against the targets that have numbers (no tolerance, no judgement of a partial day). */
export function diaryProgress(totals: PlanValues, targets: NutrientTarget[]): DiaryProgress[] {
  const out: DiaryProgress[] = [];
  for (const t of targets) {
    if (t.status !== 'ready' && t.status !== 'prescribed') continue;
    if (!isDiaryNutrient(t.nutrient)) continue;
    const key = TARGET_KEY[t.nutrient];
    const eaten = totals[key];
    const state = eaten === null ? 'unknown' : t.max !== null && eaten > t.max ? 'above' : 'ok';
    out.push({ nutrient: t.nutrient, unit: t.unit, eaten, min: t.min, max: t.max, state });
  }
  return out;
}
