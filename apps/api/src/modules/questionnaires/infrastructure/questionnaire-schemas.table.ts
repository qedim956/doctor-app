import { sql } from 'drizzle-orm';
import { check, date, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { QUESTIONNAIRE_STATUSES, type QuestionnaireSchema } from '@clinic/domain';

export const questionnaireStatusEnum = pgEnum('questionnaire_status', QUESTIONNAIRE_STATUSES);

/** Plan §15.2 `questionnaire_schemas` (versioned). Insert only. */
export const questionnaireSchemasTable = pgTable(
  'questionnaire_schemas',
  {
    id: uuid('id').primaryKey(),
    key: varchar('key', { length: 64 }).notNull(),
    version: integer('version').notNull(),
    status: questionnaireStatusEnum('status').notNull(),
    source: text('source').notNull(),
    approvedBy: text('approved_by'),
    approvedAt: date('approved_at', { mode: 'date' }),
    definition: jsonb('definition').$type<QuestionnaireSchema>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('questionnaire_schemas_key_version_unique').on(t.key, t.version),
    check(
      'questionnaire_schemas_approval',
      sql`${t.status} = 'draft' OR (${t.approvedBy} IS NOT NULL AND ${t.approvedAt} IS NOT NULL)`,
    ),
  ],
);
