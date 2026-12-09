import { z } from 'zod';

// Verified food database (CLAUDE.md §9). Values come only from a documented source; a
// nutrient the source does not report is UNKNOWN (null / no row), never 0.

export const FOOD_NUTRIENTS = {
  energy_kcal: 'kcal',
  protein_g: 'g',
  carbohydrate_g: 'g',
  fat_g: 'g',
  fiber_g: 'g',
  sugar_g: 'g',
  sodium_mg: 'mg',
  potassium_mg: 'mg',
  phosphorus_mg: 'mg',
  calcium_mg: 'mg',
  water_g: 'g',
  oxalate_mg: 'mg',
} as const;
export type FoodNutrient = keyof typeof FOOD_NUTRIENTS;
export const FOOD_NUTRIENT_KEYS = [
  'energy_kcal',
  'protein_g',
  'carbohydrate_g',
  'fat_g',
  'fiber_g',
  'sugar_g',
  'sodium_mg',
  'potassium_mg',
  'phosphorus_mg',
  'calcium_mg',
  'water_g',
  'oxalate_mg',
] as const satisfies readonly FoodNutrient[];

export const FOOD_CATEGORIES = [
  'grains',
  'bread',
  'meat',
  'fish',
  'eggs',
  'dairy',
  'fats',
  'vegetables',
  'herbs',
  'legumes',
  'fruits',
  'dried_fruits',
  'nuts',
  'sweets',
  'beverages',
  'spices',
] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const FOOD_STATES = ['raw', 'cooked', 'dry', 'prepared'] as const;
export const FOOD_VERIFICATION_STATUSES = ['pending', 'verified', 'rejected'] as const;
export type FoodVerificationStatus = (typeof FOOD_VERIFICATION_STATUSES)[number];
export const LANGUAGES = ['az', 'ru', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

const key = z.string().regex(/^[a-z][a-z0-9_]*$/);
const nutrientValue = z.number().nonnegative().nullable();

/** One food of an import file (content/foods/foods.v*.json). */
export const importedFoodSchema = z.strictObject({
  key,
  fdcId: z.number().int().positive(),
  category: z.enum(FOOD_CATEGORIES),
  state: z.enum(FOOD_STATES),
  name: z.strictObject({ az: z.string().min(1), ru: z.string().min(1), en: z.string().min(1) }),
  sourceDescription: z.string().min(1),
  /** Per 100 g edible portion; null = not reported by the source (unknown). */
  per100g: z.strictObject({
    energy_kcal: nutrientValue,
    protein_g: nutrientValue,
    carbohydrate_g: nutrientValue,
    fat_g: nutrientValue,
    fiber_g: nutrientValue,
    sugar_g: nutrientValue,
    sodium_mg: nutrientValue,
    potassium_mg: nutrientValue,
    phosphorus_mg: nutrientValue,
    calcium_mg: nutrientValue,
    water_g: nutrientValue,
    oxalate_mg: nutrientValue,
  } satisfies Record<FoodNutrient, typeof nutrientValue>),
});
export type ImportedFood = z.infer<typeof importedFoodSchema>;

export const foodImportFileSchema = z.object({
  source: z.string().min(1),
  sourceVersion: z.string().min(1),
  foods: z.array(importedFoodSchema).min(1),
});
export type FoodImportFile = z.infer<typeof foodImportFileSchema>;

export type NutrientValues = Record<FoodNutrient, number | null>;

/** Build a full nutrient record; listing every key keeps it checked by the compiler. */
export function nutrientRecord(value: (k: FoodNutrient) => number | null): NutrientValues {
  return {
    energy_kcal: value('energy_kcal'),
    protein_g: value('protein_g'),
    carbohydrate_g: value('carbohydrate_g'),
    fat_g: value('fat_g'),
    fiber_g: value('fiber_g'),
    sugar_g: value('sugar_g'),
    sodium_mg: value('sodium_mg'),
    potassium_mg: value('potassium_mg'),
    phosphorus_mg: value('phosphorus_mg'),
    calcium_mg: value('calcium_mg'),
    water_g: value('water_g'),
    oxalate_mg: value('oxalate_mg'),
  };
}

/** Nutrients of `grams` of a food with values per 100 g. Unknown stays unknown. */
export function scaleNutrients(per100g: Partial<Record<FoodNutrient, number | null>>, grams: number): NutrientValues {
  if (!Number.isFinite(grams) || grams < 0) throw new RangeError(`Invalid amount: ${grams} g`);
  return nutrientRecord((k) => {
    const v = per100g[k];
    return v === null || v === undefined ? null : (v * grams) / 100;
  });
}
