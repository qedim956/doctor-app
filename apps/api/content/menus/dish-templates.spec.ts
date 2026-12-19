import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { availableDishes, dishTemplatesSchema, foodChoices, MEAL_TYPES, nutritionGuidelinesSchema } from '@clinic/domain';

// The doctor-reviewed dish list (Dr. Leyla Elmarlı Babayeva, 2026-12-09) with the real food and rule files.
const read = (p: string): unknown => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const t = dishTemplatesSchema.parse(read('./dish-templates.v2.json'));
const g = nutritionGuidelinesSchema.parse(read('../rules/nutrition-guidelines.v7.json'));
const foods = new Set((read('../foods/foods.v1.json') as { foods: Array<{ key: string }> }).foods.map((f) => f.key));

const forProfiles = (profiles: string[], month: number) => {
  const choice = foodChoices(g, { profiles, potassiumHigh: false, allowUnapproved: false });
  return availableDishes(t, { allowed: (k) => foods.has(k) && !choice.exclude.has(k), month, allowUnapproved: false });
};

describe('dish templates v1', () => {
  it('unique ids, every food exists in the food database, no lamb (replaced by beef, 2026-12-09)', () => {
    expect(new Set(t.dishes.map((d) => d.id)).size).toBe(t.dishes.length);
    const keys = t.dishes.flatMap((d) => d.ingredients.flatMap((i) => i.foods));
    for (const k of keys) expect(foods.has(k), k).toBe(true);
    expect(keys.some((k) => k.startsWith('lamb_'))).toBe(false);
  });

  it('removed by the doctor: grapes and watermelon snacks, beans and chicken at breakfast', () => {
    const snacks = t.dishes.filter((d) => d.mealTypes.includes('snack')).flatMap((d) => d.ingredients.flatMap((i) => i.foods));
    expect(snacks).not.toContain('grapes_raw');
    expect(snacks).not.toContain('watermelon_raw');
    const breakfast = t.dishes.filter((d) => d.mealTypes.includes('breakfast') && d.id.startsWith('b.')).flatMap((d) => d.ingredients.flatMap((i) => i.foods));
    expect(breakfast).not.toContain('green_beans_raw');
    expect(breakfast).not.toContain('chicken_meat_raw');
  });

  it('diabetes + hemodialysis in December: enough dishes for a varied week, none with an excluded food', () => {
    const dishes = forProfiles(['diabetes', 'hemodialysis'], 12);
    const count = (m: (typeof MEAL_TYPES)[number]) => dishes.filter((d) => d.mealTypes.includes(m)).length;
    expect(count('breakfast') * t.rules.maxPerWeek.breakfast).toBeGreaterThanOrEqual(7);
    expect(count('lunch') * t.rules.maxPerWeek.lunch).toBeGreaterThanOrEqual(7);
    expect(count('dinner') * t.rules.maxPerWeek.dinner).toBeGreaterThanOrEqual(7);
    expect(count('snack') * t.rules.maxPerWeek.snack).toBeGreaterThanOrEqual(7 * t.rules.snacksPerDay.diabetes);
    const ids = dishes.map((d) => d.id);
    expect(ids).not.toContain('xh.plov_small'); // white rice: diabetes
    expect(ids).not.toContain('xd.lentil_soup'); // lentils: hemodialysis
    expect(ids).not.toContain('s.cherry'); // out of season
  });

  it('diabetes alone gets the diabetes-only dishes; hemodialysis alone gets white rice and pasta', () => {
    expect(forProfiles(['diabetes'], 12).map((d) => d.id)).toEqual(expect.arrayContaining(['xd.lentil_soup', 'xd.chicken_beans']));
    expect(forProfiles(['hemodialysis'], 12).map((d) => d.id)).toEqual(expect.arrayContaining(['xh.plov_small', 'xh.pasta_chicken']));
  });
});
