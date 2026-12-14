import { describe, expect, it } from 'vitest';
import { type AiMenu, availableDishes, type DishTemplate, expandMenu, menuRuleFindings, pickFood } from './dishes.js';

const dish = (id: string, mealTypes: DishTemplate['mealTypes'], ingredients: DishTemplate['ingredients'], extra: Partial<DishTemplate> = {}): DishTemplate =>
  ({ id, mealTypes, name: { az: id }, ingredients, approval: 'approved', ...extra });
const soup = dish('l.soup', ['lunch'], [{ foods: ['chicken'], grams: 100 }, { foods: ['bread_rye', 'bread_ww'], grams: 30 }], { fluidMl: 300 });
const omelet = dish('b.omelet', ['breakfast'], [{ foods: ['egg'], grams: 100 }, { foods: ['bread_rye', 'bread_ww'], grams: 30 }]);
const cherry = dish('s.cherry', ['snack'], [{ foods: ['cherry'], grams: 100 }], { months: [5, 6, 7] });
const draft = dish('d.draft', ['dinner'], [{ foods: ['fish'], grams: 100 }], { approval: 'requires_approval' });
const all = () => true;
const meal = (meal_type: AiMenu['days'][number]['meals'][number]['meal_type'], dish_id: string, portion = 1, use: string[] = []) =>
  ({ meal_type, dish_id, portion, use, dish_name: 'X', photo: 'soup' as const, steps: [], preparation_note: '' });
const menu = (meals: AiMenu['days'][number]['meals']): AiMenu => ({ language: 'az', days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, meals })) });
const rules = { maxPerWeek: { breakfast: 2, lunch: 1, dinner: 1, snack: 4 }, snacksPerDay: { default: 1, diabetes: 2 }, breadMaxGramsPerDay: 60, approval: 'reconfirm' as const, note: '' };

describe('dish templates', () => {
  it('available: approved, in season, every ingredient has an allowed food', () => {
    const ids = (month: number, allowed: (k: string) => boolean, draftToo = false) =>
      availableDishes({ dishes: [soup, omelet, cherry, draft] }, { allowed, month, allowUnapproved: draftToo }).map((d) => d.id);
    expect(ids(12, all)).toEqual(['l.soup', 'b.omelet']);
    expect(ids(6, all)).toContain('s.cherry');
    expect(ids(12, all, true)).toContain('d.draft');
    expect(ids(12, (k) => k !== 'egg')).toEqual(['l.soup']);
    expect(ids(12, (k) => k !== 'bread_rye')).toEqual(['l.soup', 'b.omelet']); // the alternative is used
  });

  it('pickFood: the composer’s allowed pick, else the first allowed alternative', () => {
    expect(pickFood(['bread_rye', 'bread_ww'], ['bread_ww'], all)).toBe('bread_ww');
    expect(pickFood(['bread_rye', 'bread_ww'], [], all)).toBe('bread_rye');
    expect(pickFood(['bread_rye', 'bread_ww'], ['bread_rye'], (k) => k !== 'bread_rye')).toBe('bread_ww');
    expect(pickFood(['x'], [], () => false)).toBeNull();
  });

  it('expand: grams × portion, alternatives, unknown dish and wrong meal type fail', () => {
    const r = expandMenu(menu([meal('lunch', 'l.soup', 1.5, ['bread_ww']), meal('breakfast', 'l.soup'), meal('dinner', 'nope')]), [soup], all);
    expect(r.plan.days[0]!.meals[0]!.items).toEqual([{ ref: 'food:chicken', amount: 150, unit: 'g' }, { ref: 'food:bread_ww', amount: 45, unit: 'g' }]);
    expect(r.dishIds[0]).toEqual({ day: 1, mealType: 'lunch', dishId: 'l.soup', fluidMl: 450 });
    expect(r.findings.map((f) => f.code)).toEqual(expect.arrayContaining(['dish_meal_type', 'unknown_dish']));
  });

  it('rules: repeats over the weekly limit, wrong snack count and too much bread fail', () => {
    const m = menu([meal('breakfast', 'b.omelet'), meal('lunch', 'l.soup'), meal('snack', 's.cherry')]);
    const r = expandMenu(m, [soup, omelet, cherry], all);
    const f = menuRuleFindings(r.plan, r.dishIds, rules, { diabetes: true, isBread: (ref) => ref.startsWith('food:bread') });
    expect(f.filter((x) => x.code === 'variety').length).toBe(3); // omelet 7 > 2, soup 7 > 1, cherry 7 > 4
    expect(f.filter((x) => x.code === 'structure').length).toBe(7); // 1 snack, diabetes needs 2
    expect(f.some((x) => x.code === 'bread_limit')).toBe(false); // 30 + 30 = 60 g
    const big = expandMenu(menu([meal('breakfast', 'b.omelet', 1.5), meal('lunch', 'l.soup')]), [soup, omelet], all);
    expect(menuRuleFindings(big.plan, big.dishIds, rules, { diabetes: false, isBread: (ref) => ref.startsWith('food:bread') }).some((x) => x.code === 'bread_limit')).toBe(true);
  });

  it('potassium-flagged dishes drop out while potassium is high', () => {
    const fish = dish('d.fish', ['dinner'], [{ foods: ['fish'], grams: 100 }], { excludeWhenPotassiumHigh: true });
    expect(availableDishes({ dishes: [fish] }, { allowed: all, month: 1, allowUnapproved: false, potassiumHigh: false })).toHaveLength(1);
    expect(availableDishes({ dishes: [fish] }, { allowed: all, month: 1, allowUnapproved: false, potassiumHigh: true })).toHaveLength(0);
  });

  it('lunch and dinner of one day must not share the main protein; snacks of one day differ', () => {
    const l = dish('l.chicken', ['lunch'], [{ foods: ['chicken'], grams: 100 }], { mainProtein: 'chicken' });
    const d1 = dish('d.chicken', ['dinner'], [{ foods: ['chicken'], grams: 100 }], { mainProtein: 'chicken' });
    const d2 = dish('d.fish', ['dinner'], [{ foods: ['fish'], grams: 100 }], { mainProtein: 'fish' });
    const apple = dish('s.apple', ['snack'], [{ foods: ['apple'], grams: 100 }]);
    const pear = dish('s.pear', ['snack'], [{ foods: ['pear'], grams: 100 }]);
    const ds = [l, d1, d2, apple, pear];
    const codes = (meals: AiMenu['days'][number]['meals']) => {
      const e = expandMenu(menu(meals), ds, all);
      return menuRuleFindings(e.plan, e.dishIds, rules, { diabetes: true, isBread: () => false, dishes: ds }).map((x) => x.code);
    };
    expect(codes([meal('lunch', 'l.chicken'), meal('dinner', 'd.chicken'), meal('snack', 's.apple'), meal('snack', 's.pear')])).toContain('protein_repeat');
    const ok = codes([meal('lunch', 'l.chicken'), meal('dinner', 'd.fish'), meal('snack', 's.apple'), meal('snack', 's.pear')]);
    expect(ok).not.toContain('protein_repeat');
    expect(ok).not.toContain('snack_repeat');
    expect(codes([meal('lunch', 'l.chicken'), meal('dinner', 'd.fish'), meal('snack', 's.apple'), meal('snack', 's.apple')])).toContain('snack_repeat');
  });
});


describe('portion scaling (owner decision 2026-12-13)', () => {
  it('a larger portion never scales oil, salt, spices or herbs above the template', () => {
    const d = dish('l.x', ['lunch'], [{ foods: ['beef'], grams: 100 }, { foods: ['oil'], grams: 5 }]);
    const e = expandMenu({ language: 'az', days: [{ day: 1, meals: [meal('lunch', 'l.x', 1.25)] }] } as AiMenu, [d], all, (k) => k === 'oil');
    expect(e.plan.days[0]!.meals[0]!.items.map((i) => [i.ref, i.amount])).toEqual([['food:beef', 125], ['food:oil', 5]]);
    const small = expandMenu({ language: 'az', days: [{ day: 1, meals: [meal('lunch', 'l.x', 0.75)] }] } as AiMenu, [d], all, (k) => k === 'oil');
    expect(small.plan.days[0]!.meals[0]!.items.map((i) => i.amount)).toEqual([75, 4]);
  });
});
