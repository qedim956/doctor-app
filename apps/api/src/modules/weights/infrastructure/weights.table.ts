import { date, index, numeric, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

/** CLAUDE.md §15 `weight_records`. Insert only; independent from the dry weight (§8). */
export const weightRecordsTable = pgTable(
  'weight_records',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    enteredBy: uuid('entered_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    weightKg: numeric('weight_kg', { precision: 5, scale: 2, mode: 'number' }).notNull(),
    measuredOn: date('measured_on', { mode: 'string' }).notNull(),
  },
  (t) => [index('weight_records_patient_day_idx').on(t.patientId, t.measuredOn, t.createdAt)],
);
