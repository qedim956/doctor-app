import { boolean, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

/** CLAUDE.md §15 `patient_consents`. Insert only: a withdrawal is a new row. */
export const patientConsentsTable = pgTable(
  'patient_consents',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    kind: text('kind', { enum: ['health_data', 'ai_processing'] }).notNull(),
    documentVersion: integer('document_version').notNull(),
    granted: boolean('granted').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('patient_consents_patient_kind_created_idx').on(t.patientId, t.kind, t.createdAt)],
);
