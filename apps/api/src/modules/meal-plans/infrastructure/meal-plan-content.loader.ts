import { readFileSync } from 'node:fs';
import { type DishTemplates, dishTemplatesSchema, type MealValidationRuleset } from '@clinic/domain';
import { loadNutritionGuidelines } from '../../../common/clinical-rules/guidelines.loader.js';
import type { MealPlanPrompt } from '../application/meal-plans.service.js';

/** Current versions. A change is a new file with a new version (CLAUDE.md §10: prompt versioning). */
export const MEAL_PLAN_PROMPT_FILE = { version: 'meal-plan.v6', path: 'content/ai/meal-plan.v6.md' };
export const DISH_TEMPLATES_FILE = 'content/menus/dish-templates.v1.json';

// Same relative path from src/ and dist/: modules/meal-plans/infrastructure → apps/api
const read = (file: string) => readFileSync(new URL(`../../../../${file}`, import.meta.url), 'utf8');

/** Menu validation section of the clinical reference; the reference must be approved. */
export function loadMealValidationRuleset(): MealValidationRuleset {
  const g = loadNutritionGuidelines();
  if (g.status !== 'approved') throw new Error(`Nutrition guidelines v${g.version} are not approved`);
  return { ...g.mealValidation, key: g.key, version: g.version };
}

/** Doctor-reviewed dishes the menu is built from; invalid content stops the API instead of guessing. */
export function loadDishTemplates(file = DISH_TEMPLATES_FILE): DishTemplates {
  const parsed = dishTemplatesSchema.safeParse(JSON.parse(read(file)));
  if (!parsed.success) {
    throw new Error(`Invalid dish templates ${file}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return parsed.data;
}

export function loadMealPlanPrompt(): MealPlanPrompt {
  return { version: MEAL_PLAN_PROMPT_FILE.version, text: read(MEAL_PLAN_PROMPT_FILE.path) };
}
