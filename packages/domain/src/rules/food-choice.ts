import { type NutritionGuidelines, ruleRuns } from './guidelines.js';

// Food choice by pathway (CLAUDE.md §7, §11): which foods a menu must not use or should avoid,
// from clinician-approved named lists. Rules awaiting approval do not run for patients.

export type FoodChoiceAction = 'exclude' | 'review' | 'avoid';

/** Food key → the rules that exclude or avoid it. */
export type FoodChoice = {
  exclude: ReadonlyMap<string, string[]>;
  /** Not in generated menus unless the doctor approves (not a contraindication). */
  review: ReadonlyMap<string, string[]>;
  avoid: ReadonlyMap<string, string[]>;
  /** Rules that applied, for provenance. */
  ruleIds: string[];
};

export type FoodChoiceContext = {
  profiles: readonly string[];
  /** Latest serum potassium above the laboratory's range. */
  potassiumHigh: boolean;
  /** Latest fresh HbA1c (%); null when missing or stale. */
  hba1cPercent?: number | null;
  /** Stone type from the intake; null when not known. */
  stoneType?: string | null;
  /** Stone findings the doctor confirmed. */
  stoneFindings?: readonly string[];
  /** Intake answer values by field (for `requireAnswers`). */
  answers?: Readonly<Record<string, unknown>>;
  allowUnapproved: boolean;
};

type FoodChoiceRules = { foodChoice: Array<Pick<NutritionGuidelines['foodChoice'][number], 'governance' | 'profiles' | 'when' | 'exclude' | 'avoid'> & { match?: 'any' | 'all'; prefer?: string[]; hba1cPercent?: number; stoneTypes?: string[]; requireFindings?: readonly string[]; excludeProfiles?: string[]; requireAnswers?: Array<{ field: string; anyOf: string[] }>; review?: string[] }> };

export function foodChoices(g: FoodChoiceRules, ctx: FoodChoiceContext): FoodChoice {
  const exclude = new Map<string, string[]>();
  const review = new Map<string, string[]>();
  const avoid = new Map<string, string[]>();
  const ruleIds: string[] = [];
  const add = (map: Map<string, string[]>, key: string, id: string) => map.set(key, [...(map.get(key) ?? []), id]);
  const preferred = new Set<string>();
  for (const r of g.foodChoice) {
    if (!ruleRuns(r.governance, ctx.allowUnapproved)) continue;
    const has = (p: string) => ctx.profiles.includes(p);
    if (!(r.match === 'all' ? r.profiles.every(has) : r.profiles.some(has))) continue;
    if (r.when === 'potassium_high' && !ctx.potassiumHigh) continue;
    if (r.when === 'hba1c_not_below' || r.when === 'hba1c_below') {
      // A missing threshold or HbA1c never relieves: the strict list stays.
      const below = r.hba1cPercent !== undefined && ctx.hba1cPercent != null && ctx.hba1cPercent < r.hba1cPercent;
      if ((r.when === 'hba1c_below') !== below) continue;
    }
    if (r.stoneTypes && !(ctx.stoneType && r.stoneTypes.includes(ctx.stoneType))) continue;
    if (r.requireFindings && !r.requireFindings.some((f) => ctx.stoneFindings?.includes(f))) continue;
    if (r.excludeProfiles?.some(has)) continue;
    if (r.requireAnswers && !r.requireAnswers.some((q) => answerIncludes(ctx.answers?.[q.field], q.anyOf))) continue;
    ruleIds.push(r.governance.id);
    for (const k of r.exclude) add(exclude, k, r.governance.id);
    for (const k of r.review ?? []) add(review, k, r.governance.id);
    for (const k of r.avoid) add(avoid, k, r.governance.id);
    for (const k of r.prefer ?? []) preferred.add(k);
  }
  // A preferred food leaves "avoid" (a combination rule decided it), never "exclude".
  for (const k of preferred) avoid.delete(k);
  return { exclude, review, avoid, ruleIds };
}

const answerIncludes = (v: unknown, anyOf: readonly string[]) =>
  Array.isArray(v) ? v.some((x) => typeof x === 'string' && anyOf.includes(x)) : typeof v === 'string' && anyOf.includes(v);

/** The strictest action over the entry's foods (a recipe with one excluded ingredient is excluded). */
export function choiceFor(entry: { foodKeys: readonly string[] }, c: FoodChoice): { action: FoodChoiceAction; ruleIds: string[] } | null {
  const ids = (map: ReadonlyMap<string, string[]>) => [...new Set(entry.foodKeys.flatMap((k) => map.get(k) ?? []))];
  const ex = ids(c.exclude);
  if (ex.length > 0) return { action: 'exclude', ruleIds: ex };
  const rv = ids(c.review);
  if (rv.length > 0) return { action: 'review', ruleIds: rv };
  const av = ids(c.avoid);
  return av.length > 0 ? { action: 'avoid', ruleIds: av } : null;
}
