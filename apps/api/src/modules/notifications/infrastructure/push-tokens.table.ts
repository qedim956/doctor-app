import { index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

/** Devices for server push (CLAUDE.md §18). The token is the key; revoked on logout or when the service rejects it. */
export const pushTokensTable = pgTable(
  'push_tokens',
  {
    token: varchar('token', { length: 200 }).primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id),
    patientId: uuid('patient_id').references(() => patientsTable.id),
    platform: text('platform', { enum: ['ios', 'android'] }).notNull(),
    language: text('language', { enum: ['az', 'ru', 'en'] }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [index('push_tokens_user_idx').on(t.userId), index('push_tokens_patient_idx').on(t.patientId)],
);
