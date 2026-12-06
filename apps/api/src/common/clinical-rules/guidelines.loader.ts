import { readFileSync } from 'node:fs';
import { type MonitoringRules, monitoringRulesSchema, type NutritionGuidelines, nutritionGuidelinesSchema } from '@clinic/domain';

/** The single clinical reference for nutrition and fluid. A change is a new file with a new version. */
export const NUTRITION_GUIDELINES_FILE = 'content/rules/nutrition-guidelines.v1.json';
export const NUTRITION_GUIDELINES = Symbol('NUTRITION_GUIDELINES');

/** Read and validate at startup: an invalid reference stops the API instead of guessing. */
export function loadNutritionGuidelines(file = NUTRITION_GUIDELINES_FILE): NutritionGuidelines {
  // Same relative path from src/ and dist/: common/clinical-rules → apps/api
  const url = new URL(`../../../${file}`, import.meta.url);
  const parsed = nutritionGuidelinesSchema.safeParse(JSON.parse(readFileSync(url, 'utf8')));
  if (!parsed.success) {
    throw new Error(`Invalid nutrition guidelines ${file}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return parsed.data;
}

/** Monitoring / assessment rules: kept apart so a change never outdates generated meal plans. */
export const MONITORING_RULES_FILE = 'content/rules/monitoring.v1.json';
export const MONITORING_RULES = Symbol('MONITORING_RULES');

export function loadMonitoringRules(file = MONITORING_RULES_FILE): MonitoringRules {
  const url = new URL(`../../../${file}`, import.meta.url);
  const parsed = monitoringRulesSchema.safeParse(JSON.parse(readFileSync(url, 'utf8')));
  if (!parsed.success) {
    throw new Error(`Invalid monitoring rules ${file}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return parsed.data;
}
