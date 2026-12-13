import { sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { CAPABILITIES } from '@clinic/domain';
import { usersTable } from './users.table.js';

export const capabilityEnum = pgEnum('capability', CAPABILITIES);

/** Grants with their revocation: who gave or took a capability and when (CLAUDE.md §5, §14). */
export const userCapabilitiesTable = pgTable(
  'user_capabilities',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id),
    capability: capabilityEnum('capability').notNull(),
    grantedBy: uuid('granted_by').references(() => usersTable.id),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull(),
    revokedBy: uuid('revoked_by').references(() => usersTable.id),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('user_capabilities_active_unique').on(t.userId, t.capability).where(sql`${t.revokedAt} IS NULL`),
    index('user_capabilities_user_idx').on(t.userId),
  ],
);
