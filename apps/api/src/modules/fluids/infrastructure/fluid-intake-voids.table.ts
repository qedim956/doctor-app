import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { fluidIntakesTable } from './fluid-intakes.table.js';

/**
 * Undo of a fluid entry (CLAUDE.md §4: medical facts are insert-only), insert only. The primary key
 * makes an entry voidable once; the entry row itself stays untouched for the history.
 */
export const fluidIntakeVoidsTable = pgTable('fluid_intake_voids', {
  intakeId: uuid('intake_id')
    .primaryKey()
    .references(() => fluidIntakesTable.id),
  voidedBy: uuid('voided_by')
    .notNull()
    .references(() => usersTable.id),
  voidedAt: timestamp('voided_at', { withTimezone: true }).notNull(),
});
