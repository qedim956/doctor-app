import { z } from 'zod';
import { type AiMealPlan, MEAL_PHOTOS, MEAL_TYPES, type MealType, type PlanFinding } from './meal-plans.js';
import { msg } from './text.js';

/**
 * Doctor-approved dish templates (content/menus/dish-templates.v*.json). The menu composer may
 * only pick these dishes and scale their portion; the backend expands a dish into its foods, so
 * every ingredient and gram is known before validation (CLAUDE.md §10–11).
 */
const key = z.string().regex(/^[a-z][a-z0-9_]*$/);
const approval = z.enum(['approved', 'reconfirm', 'requires_approval']);
const perMeal = z.strictObject({ breakfast: z.number().int().positive(), lunch: z.number().int().positive(), dinner: z.number().int().positive(), snack: z.number().int().positive() });

export const MAIN_PROTEINS = ['beef', 'chicken', 'fish', 'egg', 'legume', 'dairy'] as const;

export const dishTemplatesSchema = z.strictObject({
  key: z.literal('dish-templates'),
  version: z.number().int().positive(),
  approvedBy: z.string().min(1),
  approvedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string(),
  rules: z.strictObject({
    /** The same dish at most this many times a week, per meal type. */
    maxPerWeek: perMeal,
    /** Snacks a day: `diabetes` applies when the patient has diabetes or DKD. */
    snacksPerDay: z.strictObject({ default: z.number().int().min(0), diabetes: z.number().int().min(0) }),
    /** Bread (food category "bread") per day, raw grams. */
    breadMaxGramsPerDay: z.number().positive(),
    approval,
    note: z.string(),
  }),
  dishes: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z]+\.[a-z0-9_]+$/),
        mealTypes: z.array(z.enum(MEAL_TYPES)).min(1),
        name: z.strictObject({ az: z.string().min(1) }),
        /** Each ingredient lists its foods in order of preference (alternatives). */
        ingredients: z.array(z.strictObject({ foods: z.array(key).min(1), grams: z.number().min(1).max(400) })).min(1),
        /** Main protein of the dish: lunch and dinner of one day must not share it (owner decision 2026-12-13). */
        mainProtein: z.enum(MAIN_PROTEINS).optional(),
        /** Potassium-rich dish: not offered while the latest potassium is above the lab range (owner decision 2026-12-13). */
        excludeWhenPotassiumHigh: z.boolean().optional(),
        /** Months (1–12) when the dish is in season; absent = all year. */
        months: z.array(z.number().int().min(1).max(12)).min(1).optional(),
        /** Liquid of the dish (soup, kefir) shown for fluid tracking; absent = none counted. */
        fluidMl: z.number().positive().optional(),
        approval,
        note: z.string().optional(),
      }),
    )
    .min(1),
});
export type DishTemplates = z.infer<typeof dishTemplatesSchema>;
export type DishTemplate = DishTemplates['dishes'][number];

/** Portion factor of a dish (owner decision 2026-12-13: 0.75–1.25, was 0.5–1.5). */
export const PORTION_FACTOR = { min: 0.75, max: 1.25 } as const;

/** Dishes a menu may use: approved (a draft only with the dev flag), in season, not potassium-flagged while K is high, every ingredient allowed. */
export function availableDishes(
  t: Pick<DishTemplates, 'dishes'>,
  ctx: { allowed: (foodKey: string) => boolean; month: number; allowUnapproved: boolean; potassiumHigh?: boolean },
): DishTemplate[] {
  return t.dishes.filter(
    (d) =>
      (d.approval !== 'requires_approval' || ctx.allowUnapproved) &&
      (!d.months || d.months.includes(ctx.month)) &&
      !(d.excludeWhenPotassiumHigh && ctx.potassiumHigh) &&
      d.ingredients.every((i) => i.foods.some(ctx.allowed)),
  );
}

/** The food for one ingredient: the composer's pick if it is an allowed alternative, else the first allowed one. */
export function pickFood(foods: readonly string[], use: readonly string[], allowed: (foodKey: string) => boolean): string | null {
  return foods.find((f) => use.includes(f) && allowed(f)) ?? foods.find(allowed) ?? null;
}

/** Output of the menu composer (schema 3): dish ids and portion factors, never foods or nutrient values. */
export const aiMenuSchema = z.strictObject({
  language: z.enum(['az', 'ru', 'en']),
  days: z
    .array(
      z.strictObject({
        day: z.number().int().min(1).max(7),
        meals: z
          .array(
            z.strictObject({
              meal_type: z.enum(MEAL_TYPES),
              dish_id: z.string().min(1).max(60),
              portion: z.number().min(PORTION_FACTOR.min).max(PORTION_FACTOR.max),
              use: z.array(key).max(6),
              dish_name: z.string().trim().min(1).max(80),
              photo: z.enum(MEAL_PHOTOS),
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
export type AiMenu = z.infer<typeof aiMenuSchema>;

export const AI_MENU_JSON_SCHEMA = {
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
              required: ['meal_type', 'dish_id', 'portion', 'use', 'dish_name', 'photo', 'steps', 'preparation_note'],
              properties: {
                meal_type: { type: 'string', enum: [...MEAL_TYPES] },
                dish_id: { type: 'string' },
                portion: { type: 'number' },
                use: { type: 'array', items: { type: 'string' } },
                dish_name: { type: 'string' },
                photo: { type: 'string', enum: [...MEAL_PHOTOS] },
                steps: { type: 'array', items: { type: 'string' } },
                preparation_note: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
} as const;

const round = (n: number) => Math.round(n);

/**
 * Expand dish ids into foods (raw grams = template grams × portion). An unknown dish, a dish
 * outside the available list or served at the wrong meal is a structural failure.
 */
export function expandMenu(
  menu: AiMenu,
  dishes: readonly DishTemplate[],
  allowed: (foodKey: string) => boolean,
  /** Foods never scaled above the template amount (fat, salt, spices, herbs; owner decision 2026-12-13). */
  noScaleUp: (foodKey: string) => boolean = () => false,
): { plan: AiMealPlan; dishIds: Array<{ day: number; mealType: MealType; dishId: string; fluidMl: number | null }>; findings: PlanFinding[] } {
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const findings: PlanFinding[] = [];
  const dishIds: Array<{ day: number; mealType: MealType; dishId: string; fluidMl: number | null }> = [];
  const plan: AiMealPlan = {
    language: menu.language,
    days: menu.days.map((d) => ({
      day: d.day,
      meals: d.meals.map((m) => {
        const dish = byId.get(m.dish_id);
        const base = { meal_type: m.meal_type, dish_name: m.dish_name, photo: m.photo, steps: m.steps, preparation_note: m.preparation_note };
        if (!dish) {
          findings.push({ severity: 'fail', code: 'unknown_dish', day: d.day, message: msg('finding_unknown_dish', { day: d.day, id: m.dish_id }) });
          return { ...base, items: [] };
        }
        if (!dish.mealTypes.includes(m.meal_type)) {
          findings.push({ severity: 'fail', code: 'dish_meal_type', day: d.day, message: msg('finding_dish_meal_type', { day: d.day, id: m.dish_id, meal: m.meal_type }) });
        }
        dishIds.push({ day: d.day, mealType: m.meal_type, dishId: dish.id, fluidMl: dish.fluidMl ? round(dish.fluidMl * m.portion) : null });
        const items = dish.ingredients.flatMap((i) => {
          const food = pickFood(i.foods, m.use, allowed);
          const factor = m.portion > 1 && food && noScaleUp(food) ? 1 : m.portion;
          return food ? [{ ref: `food:${food}`, amount: round(i.grams * factor), unit: 'g' as const }] : [];
        });
        return { ...base, items };
      }),
    })),
  };
  return { plan, dishIds, findings };
}

/**
 * Variety, snack count, the daily bread limit, one main protein per day at lunch and dinner and
 * different snacks within a day (content rules, not nutrient targets).
 */
export function menuRuleFindings(
  plan: AiMealPlan,
  dishIds: ReadonlyArray<{ day: number; mealType: MealType; dishId: string }>,
  rules: DishTemplates['rules'],
  ctx: { diabetes: boolean; isBread: (ref: string) => boolean; dishes?: readonly DishTemplate[] },
): PlanFinding[] {
  const findings: PlanFinding[] = [];
  const byId = new Map((ctx.dishes ?? []).map((d) => [d.id, d]));
  for (const day of new Set(dishIds.map((x) => x.day))) {
    const of = (mealType: MealType) => dishIds.filter((x) => x.day === day && x.mealType === mealType);
    const mains = [...of('lunch'), ...of('dinner')].map((x) => byId.get(x.dishId)?.mainProtein).filter((p) => p !== undefined);
    const twice = mains.find((p, i) => mains.indexOf(p) !== i);
    if (twice) findings.push({ severity: 'fail', code: 'protein_repeat', day, message: msg('finding_protein_repeat', { day }) });
    const snacks = of('snack').map((x) => x.dishId);
    const same = snacks.find((s, i) => snacks.indexOf(s) !== i);
    if (same) findings.push({ severity: 'fail', code: 'snack_repeat', day, message: msg('finding_snack_repeat', { day, id: same }) });
  }
  const counts = new Map<string, { n: number; mealType: MealType }>();
  for (const x of dishIds) counts.set(x.dishId, { n: (counts.get(x.dishId)?.n ?? 0) + 1, mealType: x.mealType });
  for (const [id, c] of counts) {
    const max = rules.maxPerWeek[c.mealType];
    if (c.n > max) findings.push({ severity: 'fail', code: 'variety', message: msg('finding_variety', { id, n: c.n, max }) });
  }
  const snacks = ctx.diabetes ? rules.snacksPerDay.diabetes : rules.snacksPerDay.default;
  for (const d of plan.days) {
    const n = d.meals.filter((m) => m.meal_type === 'snack').length;
    if (n !== snacks) findings.push({ severity: 'fail', code: 'structure', day: d.day, message: msg('finding_snacks', { day: d.day, n, expected: snacks }) });
    const bread = d.meals.flatMap((m) => m.items).filter((i) => ctx.isBread(i.ref)).reduce((s, i) => s + i.amount, 0);
    if (bread > rules.breadMaxGramsPerDay) {
      findings.push({ severity: 'fail', code: 'bread_limit', day: d.day, message: msg('finding_bread', { day: d.day, grams: bread, max: rules.breadMaxGramsPerDay }) });
    }
  }
  return findings;
}
