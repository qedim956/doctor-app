import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

/** CLAUDE.md §15 `ai_requests` (assistant part): the patient's conversation with the AI assistant. Insert only. */
export const assistantMessagesTable = pgTable(
  'assistant_messages',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    role: text('role', { enum: ['patient', 'assistant'] }).notNull(),
    text: text('text').notNull(),
    authorUserId: uuid('author_user_id').references(() => usersTable.id),
    model: text('model'),
    promptVersion: text('prompt_version'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('assistant_messages_patient_created_idx').on(t.patientId, t.createdAt)],
);
