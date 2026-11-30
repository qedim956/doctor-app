import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { usersTable } from './users.table.js';

export const passwordResetCodesTable = pgTable(
  'password_reset_codes',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id),
    codeHash: varchar('code_hash', { length: 64 }).notNull(), // HMAC-SHA256 hex
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    failedAttempts: integer('failed_attempts').notNull().default(0),
  },
  (t) => [
    // "Latest code for this user" lookup.
    index('password_reset_codes_user_created_idx').on(t.userId, t.createdAt),
    check('password_reset_codes_attempts_non_negative', sql`${t.failedAttempts} >= 0`),
  ],
);
