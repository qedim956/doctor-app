import { index, integer, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { AUDIT_OUTCOMES } from '../domain/audit-event.js';

export const auditOutcomeEnum = pgEnum('audit_outcome', AUDIT_OUTCOMES);

/**
 * CLAUDE.md §15 `audit_logs`. Insert only. No foreign keys on purpose: the log must keep
 * its rows even if a user or patient record changes, and must not block those changes.
 */
export const auditLogsTable = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull(),
    actorUserId: uuid('actor_user_id'),
    actorRole: varchar('actor_role', { length: 32 }),
    action: varchar('action', { length: 64 }).notNull(),
    patientId: uuid('patient_id'),
    outcome: auditOutcomeEnum('outcome').notNull(),
    statusCode: integer('status_code'),
    route: varchar('route', { length: 200 }).notNull(),
  },
  (t) => [
    index('audit_logs_patient_at_idx').on(t.patientId, t.at),
    index('audit_logs_actor_at_idx').on(t.actorUserId, t.at),
  ],
);
