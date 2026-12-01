import { index, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import type { Answer } from '@clinic/domain';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';
import { questionnaireSchemasTable } from './questionnaire-schemas.table.js';

/** Plan §15.2 `questionnaire_answers`: one row per saved answer, insert only. */
export const questionnaireAnswersTable = pgTable(
  'questionnaire_answers',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    versionId: uuid('version_id')
      .notNull()
      .references(() => questionnaireSchemasTable.id),
    fieldKey: varchar('field_key', { length: 128 }).notNull(),
    answer: jsonb('answer').$type<Answer>().notNull(),
    answeredBy: uuid('answered_by')
      .notNull()
      .references(() => usersTable.id),
    answeredAt: timestamp('answered_at', { withTimezone: true }).notNull(),
  },
  // Serves both "latest per field" (DISTINCT ON field_key ... answered_at DESC) and history.
  (t) => [index('questionnaire_answers_patient_version_field_idx').on(t.patientId, t.versionId, t.fieldKey, t.answeredAt)],
);
