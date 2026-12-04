import { readFileSync } from 'node:fs';
import {
  type AiMealPlan,
  aiMealPlanSchema,
  type CatalogEntry,
  type MealValidationRuleset,
  type NutrientTarget,
  nutritionGuidelinesSchema,
  planGenerationBlock,
  type PlanValues,
  validateMealPlan,
} from '@clinic/domain';

// Menu Validation Engine (CLAUDE.md §11) with the real clinical reference (±10 % for energy only).

const guidelines = nutritionGuidelinesSchema.parse(JSON.parse(readFileSync(new URL('./nutrition-guidelines.v1.json', import.meta.url), 'utf8')));
const ruleset: MealValidationRuleset = { ...guidelines.mealValidation, key: guidelines.key, version: guidelines.version };

const v = (o: Partial<PlanValues>): PlanValues => ({
  energy_kcal: 0, protein_g: 0, carbohydrate_g: 0, fat_g: 0, sodium_mg: 0, potassium_mg: 0, phosphorus_mg: 0, calcium_mg: 0, animal_protein_g: 0, ...o,
});
const entry = (ref: string, values: PlanValues, usable = true): [string, CatalogEntry] => [
  ref,
  { ref, kind: ref.startsWith('recipe:') ? 'recipe' : 'food', usable, names: { az: ref, ru: ref, en: ref }, category: 'x', values },
];
// Per serving (recipe) / per 100 g (food).
const catalog = new Map<string, CatalogEntry>([
  entry('recipe:dish', v({ energy_kcal: 600, protein_g: 20, sodium_mg: 500, potassium_mg: 700 })),
  entry('food:bread', v({ energy_kcal: 250, protein_g: 8, sodium_mg: 400, potassium_mg: 100 })),
  entry('food:mystery', v({ energy_kcal: 100, protein_g: 1, sodium_mg: null })),
  entry('food:pending', v({}), false),
]);

/** Same three meals every day: bread 100 g + dish + dish = 1450 kcal, 48 g protein, 1400 mg Na. */
const plan = (over?: (d: number) => AiMealPlan['days'][number]['meals']): AiMealPlan => ({
  language: 'az',
  days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
    day,
    meals: over?.(day) ?? [
      { meal_type: 'breakfast', items: [{ ref: 'food:bread', amount: 100, unit: 'g' }], preparation_note: '' },
      { meal_type: 'lunch', items: [{ ref: 'recipe:dish', amount: 1, unit: 'serving' }], preparation_note: '' },
      { meal_type: 'dinner', items: [{ ref: 'recipe:dish', amount: 1, unit: 'serving' }], preparation_note: '' },
    ],
  })),
});
const target = (o: Partial<NutrientTarget> & Pick<NutrientTarget, 'nutrient' | 'unit'>): NutrientTarget => ({
  status: 'ready', min: null, max: null, basis: null, alert: null, alternatives: [], ruleIds: [], sources: [], reason: null, ...o,
});
const SODIUM = target({ nutrient: 'sodium', unit: 'mg', max: 2300 });
const run = (p: AiMealPlan, targets: NutrientTarget[], allergiesText: string | null = null) =>
  validateMealPlan(p, catalog, targets, ruleset, { allergiesText });

describe('meal validation (nutrition-guidelines v1)', () => {
  it('±10 % for energy only, hard max limits, doctor approval always', () => {
    expect(ruleset).toMatchObject({ tolerancePercent: 10, toleranceAppliesTo: ['energy'], doctorApproval: 'always', requiredMeals: ['breakfast', 'lunch', 'dinner'] });
  });

  it('recalculates daily totals from the catalog; within targets → passed (salt disclosed as info)', () => {
    const r = run(plan(), [SODIUM, target({ nutrient: 'energy', unit: 'kcal', min: 1500, max: 1500 })]);
    expect(r.days[0]?.totals).toMatchObject({ energy_kcal: 1450, protein_g: 48, sodium_mg: 1400 });
    expect(r.outcome).toBe('passed'); // 1450 is within 1500 ± 10 %
    expect(r.findings.map((f) => f.code)).toEqual(['salt_not_counted']);
  });

  it('energy range gets ±10 %; just outside fails', () => {
    // 1450 kcal vs 1650–1700: lower bound 1485 → fail
    const r = run(plan(), [target({ nutrient: 'energy', unit: 'kcal', min: 1650, max: 1700 })]);
    expect(r.outcome).toBe('failed');
    expect(r.findings[0]).toMatchObject({ code: 'out_of_range', day: 1, value: 1450 });
  });

  it('protein and other safety ranges get no tolerance', () => {
    // protein 48 g vs 50–56 g: with ±10 % it would pass (45), without it fails
    const r = run(plan(), [target({ nutrient: 'protein', unit: 'g', min: 50, max: 56 })]);
    expect(r.outcome).toBe('failed');
    expect(r.findings[0]).toMatchObject({ code: 'out_of_range', value: 48, limit: { min: 50, max: 56 } });
  });

  it('K/P in monitoring mode are tracked, not checked', () => {
    const k = target({ nutrient: 'potassium', unit: 'mg', status: 'monitoring' });
    expect(run(plan(), [k]).outcome).toBe('passed');
  });

  it('a max-only limit is hard: no tolerance', () => {
    // potassium 1500 mg vs the doctor's 1450 mg limit
    const r = run(plan(), [target({ nutrient: 'potassium', unit: 'mg', status: 'prescribed', max: 1450 })]);
    expect(r.outcome).toBe('failed');
    expect(r.findings[0]).toMatchObject({ code: 'above_max', value: 1500 });
  });

  it('unknown nutrient value of a constrained nutrient → incomplete_data, never counted as 0', () => {
    const withMystery = plan(() => [
      { meal_type: 'breakfast', items: [{ ref: 'food:mystery', amount: 100, unit: 'g' }], preparation_note: '' },
      { meal_type: 'lunch', items: [{ ref: 'recipe:dish', amount: 1, unit: 'serving' }], preparation_note: '' },
      { meal_type: 'dinner', items: [{ ref: 'recipe:dish', amount: 1, unit: 'serving' }], preparation_note: '' },
    ]);
    const r = run(withMystery, [SODIUM]);
    expect(r.days[0]?.totals.sodium_mg).toBeNull();
    expect(r.outcome).toBe('incomplete_data');
  });

  it('unknown or unverified references and a missing required meal fail', () => {
    const bad = plan((day) => [
      { meal_type: 'breakfast', items: [{ ref: day === 1 ? 'food:invented' : 'food:pending', amount: 100, unit: 'g' }], preparation_note: '' },
      { meal_type: 'lunch', items: [{ ref: 'recipe:dish', amount: 1, unit: 'serving' }], preparation_note: '' },
    ]);
    const codes = run(bad, []).findings.map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(['unknown_ref', 'unusable_ref', 'structure']));
  });

  it('targets the engine could not set and free-text allergies go to the doctor (requires_review)', () => {
    const k = target({ nutrient: 'potassium', unit: 'mg', status: 'incomplete_data', reason: 'Analiz yoxdur' });
    expect(run(plan(), [k]).outcome).toBe('requires_review');
    expect(run(plan(), [], 'qoz-fındıq').outcome).toBe('requires_review');
  });

  it('LLM output schema: 7 days, recipe in servings, food in grams, sane amounts', () => {
    expect(aiMealPlanSchema.safeParse(plan()).success).toBe(true);
    const wrongUnit = plan(() => [{ meal_type: 'lunch', items: [{ ref: 'recipe:dish', amount: 150, unit: 'g' }], preparation_note: '' }]);
    expect(aiMealPlanSchema.safeParse(wrongUnit).success).toBe(false);
    expect(aiMealPlanSchema.safeParse({ ...plan(), days: plan().days.slice(0, 6) }).success).toBe(false);
  });

  it('no plan is generated while a target needs the doctor or targets are not ready', () => {
    expect(planGenerationBlock({ status: 'ready', targets: [SODIUM] })).toBeNull();
    expect(planGenerationBlock({ status: 'ready', targets: [target({ nutrient: 'protein', unit: 'g', status: 'requires_clinician_review' })] })).toBe('targets_require_doctor');
    expect(planGenerationBlock({ status: 'incomplete_data', targets: [] })).toBe('targets_incomplete_data');
    // High K lab without the clinician's limit: the doctor sets the limit first.
    expect(planGenerationBlock({ status: 'ready', targets: [target({ nutrient: 'potassium', unit: 'mg', status: 'monitoring', alert: 'lab_high' })] })).toBe('targets_require_doctor');
    expect(planGenerationBlock({ status: 'ready', targets: [target({ nutrient: 'potassium', unit: 'mg', status: 'monitoring' })] })).toBeNull();
  });
});
