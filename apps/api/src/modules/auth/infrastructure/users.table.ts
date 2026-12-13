import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { LOCALES, USER_ROLES } from '@clinic/domain';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

export const userRoleEnum = pgEnum('user_role', USER_ROLES);

export const usersTable = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    email: varchar('email', { length: 254 }).notNull().unique(), // stored lowercased
    passwordHash: text('password_hash').notNull(),
    role: userRoleEnum('role').notNull(),
    // One app account per patient.
    patientId: uuid('patient_id')
      .unique()
      .references(() => patientsTable.id),
    mustChangePassword: boolean('must_change_password').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }).notNull(),
    language: varchar('language', { length: 2, enum: LOCALES }).notNull().default('az'),
  },
  (t) => [
    check('users_language', sql`${t.language} IN ('az', 'ru', 'en')`),
    check(
      'users_role_patient_link',
      sql`(${t.role} = 'patient' AND ${t.patientId} IS NOT NULL) OR (${t.role} = 'doctor' AND ${t.patientId} IS NULL)`,
    ),
  ],
);
