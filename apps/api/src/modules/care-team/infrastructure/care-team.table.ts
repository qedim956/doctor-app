import { sql } from 'drizzle-orm';
import { index, integer, pgEnum, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { DOCTOR_APPROVAL_STATUSES, LINK_REQUEST_STATUSES } from '@clinic/domain';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

export const doctorApprovalStatusEnum = pgEnum('doctor_approval_status', DOCTOR_APPROVAL_STATUSES);

/** CLAUDE.md §15 `doctor_profiles`. What patients see when choosing a doctor. */
export const doctorProfilesTable = pgTable('doctor_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => usersTable.id),
  fullName: varchar('full_name', { length: 200 }).notNull(),
  degree: varchar('degree', { length: 100 }).notNull(),
  specialty: varchar('specialty', { length: 100 }).notNull(),
  /** CLAUDE.md §14: set by an administrator; new profiles start as pending. */
  approvalStatus: doctorApprovalStatusEnum('approval_status').notNull().default('pending'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});

/** A doctor's workplaces; position 0 is the main one. Replaced as a whole on profile save. */
export const doctorWorkplacesTable = pgTable(
  'doctor_workplaces',
  {
    doctorUserId: uuid('doctor_user_id')
      .notNull()
      .references(() => doctorProfilesTable.userId),
    position: integer('position').notNull(),
    clinicName: varchar('clinic_name', { length: 200 }).notNull(),
    receptionHours: varchar('reception_hours', { length: 200 }),
  },
  (t) => [primaryKey({ columns: [t.doctorUserId, t.position] })],
);

export const linkRequestStatusEnum = pgEnum('link_request_status', LINK_REQUEST_STATUSES);

/** Patient → doctor connection requests (consent + doctor's decision). */
export const doctorLinkRequestsTable = pgTable(
  'doctor_link_requests',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    doctorUserId: uuid('doctor_user_id')
      .notNull()
      .references(() => usersTable.id),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => usersTable.id),
    status: linkRequestStatusEnum('status').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: uuid('decided_by').references(() => usersTable.id),
  },
  (t) => [
    uniqueIndex('doctor_link_requests_pending_unique')
      .on(t.patientId, t.doctorUserId)
      .where(sql`${t.status} = 'pending'`),
    index('doctor_link_requests_doctor_status_idx').on(t.doctorUserId, t.status),
  ],
);
