import { sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { DOCTOR_PATIENT_LINK_SOURCES } from '../domain/doctor-patient-link.js';
import { patientsTable } from './patients.table.js';

export const doctorPatientLinkSourceEnum = pgEnum('doctor_patient_link_source', DOCTOR_PATIENT_LINK_SOURCES);

/**
 * CLAUDE.md §5: a doctor sees only patients assigned to them. One active link per pair;
 * revoking sets `revoked_at` (the row stays as history).
 */
export const doctorPatientLinksTable = pgTable(
  'doctor_patient_links',
  {
    id: uuid('id').primaryKey(),
    doctorUserId: uuid('doctor_user_id')
      .notNull()
      .references(() => usersTable.id),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    source: doctorPatientLinkSourceEnum('source').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('doctor_patient_links_active_unique')
      .on(t.doctorUserId, t.patientId)
      .where(sql`${t.revokedAt} IS NULL`),
    index('doctor_patient_links_patient_idx').on(t.patientId),
  ],
);
