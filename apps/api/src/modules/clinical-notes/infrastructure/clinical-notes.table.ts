import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

/** CLAUDE.md §15 `clinical_notes`. Insert only. */
export const clinicalNotesTable = pgTable(
  'clinical_notes',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => usersTable.id),
    text: text('text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('clinical_notes_patient_created_idx').on(t.patientId, t.createdAt)],
);
