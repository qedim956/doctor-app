import { index, integer, jsonb, pgEnum, pgTable, real, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import type { AiMealPlan, DayTotals, MealPlanOutcome, PlanFinding } from '@clinic/domain';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';
import type { MealPlanSwap, ResolvedDay, TargetsSnapshot } from '../domain/meal-plan.js';

export const mealPlanGenerationEnum = pgEnum('meal_plan_generation', ['generating', 'done', 'failed']);
export const mealPlanOutcomeEnum = pgEnum('meal_plan_outcome', ['passed', 'failed', 'requires_review', 'incomplete_data']);
export const mealPlanDecisionEnum = pgEnum('meal_plan_decision', ['approved', 'rejected']);

/**
 * AI-assisted 7-day plans (CLAUDE.md §10). Generation fields are written once when the job
 * finishes; the clinical decision lives in meal_plan_reviews (insert only).
 */
export const mealPlansTable = pgTable(
  'meal_plans',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => usersTable.id),
    generation: mealPlanGenerationEnum('generation').notNull(),
    errorCode: varchar('error_code', { length: 64 }),
    outcome: mealPlanOutcomeEnum('outcome'),
    /** LLM output as validated (references and amounts only). */
    plan: jsonb('plan').$type<AiMealPlan>(),
    /** Names and values of the used references at generation time, with daily totals. */
    resolved: jsonb('resolved').$type<ResolvedDay[]>(),
    totals: jsonb('totals').$type<DayTotals[]>(),
    findings: jsonb('findings').$type<PlanFinding[]>(),
    targets: jsonb('targets').$type<TargetsSnapshot>().notNull(),
    model: varchar('model', { length: 64 }),
    promptVersion: varchar('prompt_version', { length: 32 }).notNull(),
    schemaVersion: integer('schema_version').notNull(),
    validationRulesetVersion: integer('validation_ruleset_version').notNull(),
    attempts: integer('attempts').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [index('meal_plans_patient_idx').on(t.patientId, t.createdAt)],
);

export const mealPlanReviewsTable = pgTable(
  'meal_plan_reviews',
  {
    id: uuid('id').primaryKey(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => mealPlansTable.id),
    decision: mealPlanDecisionEnum('decision').notNull(),
    note: text('note'),
    reviewedBy: uuid('reviewed_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('meal_plan_reviews_plan_idx').on(t.planId, t.createdAt)],
);

/** Patient dish swaps in an approved plan (decision 2026-12-19). Insert only; the doctor sees them. */
export const mealPlanSwapsTable = pgTable(
  'meal_plan_swaps',
  {
    id: uuid('id').primaryKey(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => mealPlansTable.id),
    day: integer('day').notNull(),
    mealIndex: integer('meal_index').notNull(),
    fromDishId: varchar('from_dish_id', { length: 64 }),
    toDishId: varchar('to_dish_id', { length: 64 }).notNull(),
    portion: real('portion').notNull(),
    planMeal: jsonb('plan_meal').$type<MealPlanSwap['planMeal']>().notNull(),
    resolvedMeal: jsonb('resolved_meal').$type<MealPlanSwap['resolvedMeal']>().notNull(),
    outcome: mealPlanOutcomeEnum('outcome').notNull(),
    totals: jsonb('totals').$type<DayTotals[]>().notNull(),
    findings: jsonb('findings').$type<PlanFinding[]>().notNull(),
    swappedBy: uuid('swapped_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('meal_plan_swaps_plan_idx').on(t.planId, t.createdAt)],
);
