import { readFileSync } from 'node:fs';
import type { MealValidationRuleset } from '@clinic/domain';
import { loadNutritionGuidelines } from '../../../common/clinical-rules/guidelines.loader.js';
import type { MealPlanPrompt } from '../application/meal-plans.service.js';

/** Current versions. A change is a new file with a new version (CLAUDE.md §10: prompt versioning). */
export const MEAL_PLAN_PROMPT_FILE = { version: 'meal-plan.v2', path: 'content/ai/meal-plan.v2.md' };

// Same relative path from src/ and dist/: modules/meal-plans/infrastructure → apps/api
const read = (file: string) => readFileSync(new URL(`../../../../${file}`, import.meta.url), 'utf8');

/** Menu validation section of the clinical reference; the reference must be approved. */
export function loadMealValidationRuleset(): MealValidationRuleset {
  const g = loadNutritionGuidelines();
  if (g.status !== 'approved') throw new Error(`Nutrition guidelines v${g.version} are not approved`);
  return { ...g.mealValidation, key: g.key, version: g.version };
}

export function loadMealPlanPrompt(): MealPlanPrompt {
  return { version: MEAL_PLAN_PROMPT_FILE.version, text: read(MEAL_PLAN_PROMPT_FILE.path) };
}
