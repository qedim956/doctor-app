import { index, integer, numeric, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { GLUCOSE_CONTEXTS, GLUCOSE_UNITS } from '@clinic/domain';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

// CLAUDE.md §15. Insert only.

const base = {
  id: uuid('id').primaryKey(),
  patientId: uuid('patient_id')
    .notNull()
    .references(() => patientsTable.id),
  enteredBy: uuid('entered_by')
    .notNull()
    .references(() => usersTable.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  measuredAt: timestamp('measured_at', { withTimezone: true }).notNull(),
};

export const bloodPressureRecordsTable = pgTable(
  'blood_pressure_records',
  { ...base, systolic: integer('systolic').notNull(), diastolic: integer('diastolic').notNull(), pulse: integer('pulse') },
  (t) => [index('blood_pressure_records_patient_idx').on(t.patientId, t.measuredAt)],
);

/** Value as entered, in its own unit (no silent conversion, CLAUDE.md §16). */
export const glucoseRecordsTable = pgTable(
  'glucose_records',
  {
    ...base,
    value: numeric('value', { precision: 6, scale: 1, mode: 'number' }).notNull(),
    unit: varchar('unit', { length: 8, enum: GLUCOSE_UNITS }).notNull(),
    context: varchar('context', { length: 16, enum: GLUCOSE_CONTEXTS }).notNull(),
  },
  (t) => [index('glucose_records_patient_idx').on(t.patientId, t.measuredAt)],
);

/** Home urine pH from a test strip (kidney stones, owner 2026-12-20). Insert only. */
export const urinePhRecordsTable = pgTable(
  'urine_ph_records',
  { ...base, value: numeric('value', { precision: 3, scale: 1, mode: 'number' }).notNull() },
  (t) => [index('urine_ph_records_patient_idx').on(t.patientId, t.measuredAt)],
);
