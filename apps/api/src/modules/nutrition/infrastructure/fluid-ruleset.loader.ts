import { readFileSync } from 'node:fs';
import { type FluidRuleset, fluidRulesetSchema } from '@clinic/domain';

/** Current fluid ruleset file. A change to the rules is a new file with a new version. */
export const FLUID_RULESET_FILE = 'content/rules/fluid.v1.json';

/** Read and validate at startup: an invalid ruleset stops the API instead of guessing. */
export function loadFluidRuleset(file = FLUID_RULESET_FILE): FluidRuleset {
  // Same relative path from src/ and dist/: modules/nutrition/infrastructure → apps/api
  const url = new URL(`../../../../${file}`, import.meta.url);
  const parsed = fluidRulesetSchema.safeParse(JSON.parse(readFileSync(url, 'utf8')));
  if (!parsed.success) {
    throw new Error(`Invalid fluid ruleset ${file}: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
  }
  return parsed.data;
}
