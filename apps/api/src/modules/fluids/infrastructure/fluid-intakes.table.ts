import { sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { FLUID_AMOUNT_MAX_ML, FLUID_AMOUNT_MIN_ML, FLUID_SOURCES } from '@clinic/domain';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

export const fluidSourceEnum = pgEnum('fluid_source', FLUID_SOURCES);

// One row per drink. Daily totals are computed, never stored (handoff §7).
export const fluidIntakesTable = pgTable(
  'fluid_intakes',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    amountMl: integer('amount_ml').notNull(),
    // Existing rows were all manual drink entries.
    source: fluidSourceEnum('source').notNull().default('drink'),
    consumedAt: timestamp('consumed_at', { withTimezone: true }).notNull(), // UTC instant
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Range queries per day: patient_id = ? AND consumed_at >= ? AND consumed_at < ?
    index('fluid_intakes_patient_consumed_idx').on(t.patientId, t.consumedAt),
    // Second line of defence behind FluidIntake.create (technical bound, not clinical).
    check(
      'fluid_intakes_amount_ml_range',
      sql`${t.amountMl} BETWEEN ${sql.raw(String(FLUID_AMOUNT_MIN_ML))} AND ${sql.raw(String(FLUID_AMOUNT_MAX_ML))}`,
    ),
  ],
);
