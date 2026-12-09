import { date, index, integer, numeric, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

// CLAUDE.md §15: dialysis records, urine output records. Insert only.

const base = {
  id: uuid('id').primaryKey(),
  patientId: uuid('patient_id')
    .notNull()
    .references(() => patientsTable.id),
  enteredBy: uuid('entered_by')
    .notNull()
    .references(() => usersTable.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
};

const kg = (name: string) => numeric(name, { precision: 5, scale: 2, mode: 'number' });

/** Dry weight is stored independently from body weight (CLAUDE.md §8). */
export const dryWeightRecordsTable = pgTable(
  'dry_weight_records',
  { ...base, weightKg: kg('weight_kg').notNull(), effectiveFrom: date('effective_from', { mode: 'string' }).notNull() },
  (t) => [index('dry_weight_records_patient_idx').on(t.patientId, t.effectiveFrom)],
);

export const dialysisSessionsTable = pgTable(
  'dialysis_sessions',
  {
    ...base,
    sessionDate: date('session_date', { mode: 'string' }).notNull(),
    preWeightKg: kg('pre_weight_kg').notNull(),
    postWeightKg: kg('post_weight_kg'),
    durationMinutes: integer('duration_minutes'),
  },
  (t) => [index('dialysis_sessions_patient_date_idx').on(t.patientId, t.sessionDate, t.createdAt)],
);

/** Residual urine with its measurement period (CLAUDE.md §8). */
export const urineOutputRecordsTable = pgTable(
  'urine_output_records',
  {
    ...base,
    volumeMl: integer('volume_ml').notNull(),
    periodHours: integer('period_hours').notNull(),
    measuredOn: date('measured_on', { mode: 'string' }).notNull(),
  },
  (t) => [index('urine_output_records_patient_idx').on(t.patientId, t.measuredOn)],
);
