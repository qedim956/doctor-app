import { index, jsonb, pgEnum, pgTable, primaryKey, real, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { FOOD_LOG_SOURCES, MEAL_TYPES, type PlanValues } from '@clinic/domain';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

export const mealTypeEnum = pgEnum('meal_type', MEAL_TYPES);
export const foodLogSourceEnum = pgEnum('food_log_source', FOOD_LOG_SOURCES);
export const portionUnitEnum = pgEnum('portion_unit', ['serving', 'g']);

/** Food diary (CLAUDE.md §12). Insert only; undo is a row in food_log_voids. */
export const foodLogsTable = pgTable(
  'food_logs',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    eatenAt: timestamp('eaten_at', { withTimezone: true }).notNull(),
    mealType: mealTypeEnum('meal_type').notNull(),
    ref: varchar('ref', { length: 80 }).notNull(),
    names: jsonb('names').$type<{ az: string; ru: string; en: string }>().notNull(),
    amount: real('amount').notNull(),
    unit: portionUnitEnum('unit').notNull(),
    /** Values for this amount at the time of writing (snapshot for traceability). */
    values: jsonb('values').$type<PlanValues>().notNull(),
    /** Water in this amount, mL (K14); null = unknown. */
    waterMl: real('water_ml'),
    source: foodLogSourceEnum('source').notNull(),
    planId: uuid('plan_id'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('food_logs_patient_eaten_idx').on(t.patientId, t.eatenAt)],
);

export const foodLogVoidsTable = pgTable(
  'food_log_voids',
  {
    entryId: uuid('entry_id')
      .notNull()
      .references(() => foodLogsTable.id),
    voidedBy: uuid('voided_by')
      .notNull()
      .references(() => usersTable.id),
    voidedAt: timestamp('voided_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.entryId] })],
);
