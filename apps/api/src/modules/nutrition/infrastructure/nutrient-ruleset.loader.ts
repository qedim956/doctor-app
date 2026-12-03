import { readFileSync } from 'node:fs';
import { type NutrientRuleset, nutrientRulesetSchema } from '@clinic/domain';

/** Current nutrient-target ruleset. A change to the rules is a new file with a new version. */
export const NUTRIENT_RULESET_FILE = 'content/rules/nutrients.v1.json';

/** Read and validate at startup: an invalid ruleset stops the API instead of guessing. */
export function loadNutrientRuleset(file = NUTRIENT_RULESET_FILE): NutrientRuleset {
  const url = new URL(`../../../../${file}`, import.meta.url);
  const parsed = nutrientRulesetSchema.safeParse(JSON.parse(readFileSync(url, 'utf8')));
  if (!parsed.success) {
    throw new Error(`Invalid nutrient ruleset ${file}: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
  }
  return parsed.data;
}
