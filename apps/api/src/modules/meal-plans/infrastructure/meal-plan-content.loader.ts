import { readFileSync } from 'node:fs';
import { type MealValidationRuleset, mealValidationRulesetSchema } from '@clinic/domain';
import type { MealPlanPrompt } from '../application/meal-plans.service.js';

/** Current versions. A change is a new file with a new version (CLAUDE.md §10: prompt versioning). */
export const MEAL_VALIDATION_FILE = 'content/rules/meal-validation.v1.json';
export const MEAL_PLAN_PROMPT_FILE = { version: 'meal-plan.v1', path: 'content/ai/meal-plan.v1.md' };

// Same relative path from src/ and dist/: modules/meal-plans/infrastructure → apps/api
const read = (file: string) => readFileSync(new URL(`../../../../${file}`, import.meta.url), 'utf8');

export function loadMealValidationRuleset(file = MEAL_VALIDATION_FILE): MealValidationRuleset {
  const parsed = mealValidationRulesetSchema.safeParse(JSON.parse(read(file)));
  if (!parsed.success) throw new Error(`Invalid meal validation ruleset ${file}: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
  if (parsed.data.status !== 'approved') throw new Error(`Meal validation ruleset ${file} is not approved`);
  return parsed.data;
}

export function loadMealPlanPrompt(): MealPlanPrompt {
  return { version: MEAL_PLAN_PROMPT_FILE.version, text: read(MEAL_PLAN_PROMPT_FILE.path) };
}
