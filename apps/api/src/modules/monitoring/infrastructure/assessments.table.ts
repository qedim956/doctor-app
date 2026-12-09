import { boolean, date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

/** Clinician assessments (SGA, fluid status, nutrition screening). Insert only. */
export const nutritionAssessmentsTable = pgTable(
  'nutrition_assessments',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    kind: text('kind', { enum: ['sga', 'fluid_assessment', 'nutrition_screening'] }).notNull(),
    assessedOn: date('assessed_on', { mode: 'string' }).notNull(),
    sgaRating: text('sga_rating', { enum: ['A', 'B', 'C'] }),
    stable: boolean('stable'),
    note: text('note'),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('nutrition_assessments_patient_idx').on(t.patientId, t.assessedOn)],
);
