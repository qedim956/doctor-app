import { integer, numeric, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { FOOD_CATEGORIES, FOOD_STATES, FOOD_VERIFICATION_STATUSES, LANGUAGES } from '@clinic/domain';

// CLAUDE.md §9, §15: food_items, food_translations, food_nutrients.

export const foodCategoryEnum = pgEnum('food_category', FOOD_CATEGORIES);
export const foodStateEnum = pgEnum('food_state', FOOD_STATES);
export const foodVerificationEnum = pgEnum('food_verification_status', FOOD_VERIFICATION_STATUSES);
export const languageEnum = pgEnum('language', LANGUAGES);

export const foodItemsTable = pgTable(
  'food_items',
  {
    id: uuid('id').primaryKey(),
    /** Stable readable key, e.g. rice_white_raw (unique per source version). */
    key: varchar('key', { length: 64 }).notNull(),
    source: varchar('source', { length: 120 }).notNull(),
    sourceVersion: varchar('source_version', { length: 60 }).notNull(),
    /** The food's id in the source (USDA fdc_id). */
    sourceFoodId: integer('source_food_id').notNull(),
    sourceDescription: text('source_description').notNull(),
    category: foodCategoryEnum('category').notNull(),
    state: foodStateEnum('state').notNull(),
    /** Must be verified by a clinician before use in meal plans (CLAUDE.md §9). */
    verificationStatus: foodVerificationEnum('verification_status').notNull().default('pending'),
    verifiedBy: text('verified_by'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('food_items_source_food_unique').on(t.source, t.sourceVersion, t.sourceFoodId),
    unique('food_items_key_version_unique').on(t.key, t.sourceVersion),
  ],
);

export const foodTranslationsTable = pgTable(
  'food_translations',
  {
    foodId: uuid('food_id')
      .notNull()
      .references(() => foodItemsTable.id),
    language: languageEnum('language').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.foodId, t.language] })],
);

/** Per 100 g edible portion. A missing row means "not reported" (unknown, never 0). */
export const foodNutrientsTable = pgTable(
  'food_nutrients',
  {
    foodId: uuid('food_id')
      .notNull()
      .references(() => foodItemsTable.id),
    nutrient: varchar('nutrient', { length: 32 }).notNull(),
    amountPer100g: numeric('amount_per_100g', { precision: 12, scale: 4, mode: 'number' }).notNull(),
    unit: varchar('unit', { length: 8 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.foodId, t.nutrient] })],
);
