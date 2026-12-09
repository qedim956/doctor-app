import { integer, numeric, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { RECIPE_CATEGORIES } from '@clinic/domain';
import { foodItemsTable, languageEnum } from '../../foods/infrastructure/foods.table.js';

// CLAUDE.md §9, §15: recipes, recipe_ingredients (+ names per language).

export const recipeCategoryEnum = pgEnum('recipe_category', RECIPE_CATEGORIES);
export const recipeStatusEnum = pgEnum('recipe_status', ['draft', 'approved']);

export const recipesTable = pgTable(
  'recipes',
  {
    id: uuid('id').primaryKey(),
    key: varchar('key', { length: 64 }).notNull(),
    /** Version of the recipe file it came from; a changed recipe is a new version. */
    version: integer('version').notNull(),
    status: recipeStatusEnum('status').notNull(),
    source: text('source').notNull(),
    approvedBy: text('approved_by'),
    category: recipeCategoryEnum('category').notNull(),
    servings: integer('servings').notNull(),
    waterMl: integer('water_ml'),
    cookedWeightG: numeric('cooked_weight_g', { precision: 8, scale: 1, mode: 'number' }),
    preparation: text('preparation').notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [unique('recipes_key_version_unique').on(t.key, t.version)],
);

export const recipeTranslationsTable = pgTable(
  'recipe_translations',
  {
    recipeId: uuid('recipe_id')
      .notNull()
      .references(() => recipesTable.id),
    language: languageEnum('language').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.language] })],
);

export const recipeIngredientsTable = pgTable(
  'recipe_ingredients',
  {
    recipeId: uuid('recipe_id')
      .notNull()
      .references(() => recipesTable.id),
    position: integer('position').notNull(),
    foodId: uuid('food_id')
      .notNull()
      .references(() => foodItemsTable.id),
    grams: numeric('grams', { precision: 8, scale: 1, mode: 'number' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.position] })],
);
