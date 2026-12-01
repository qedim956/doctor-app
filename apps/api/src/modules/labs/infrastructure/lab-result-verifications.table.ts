import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { labResultsTable } from './lab-results.table.js';

/**
 * A doctor confirmed a lab result (CLAUDE.md §6 verification status). Insert only; the
 * primary key allows one verification per result. The result row itself never changes.
 */
export const labResultVerificationsTable = pgTable('lab_result_verifications', {
  labResultId: uuid('lab_result_id')
    .primaryKey()
    .references(() => labResultsTable.id),
  verifiedBy: uuid('verified_by')
    .notNull()
    .references(() => usersTable.id),
  verifiedAt: timestamp('verified_at', { withTimezone: true }).notNull(),
});
