import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

/** `cleared`: the doctor withdrew the individual prescription (the guideline applies again). */
export const fluidPrescriptionKindEnum = pgEnum('fluid_prescription_kind', ['minimum', 'maximum', 'cleared']);

/** Clinician's individual daily fluid prescription. Insert only; the newest row is current. */
export const fluidPrescriptionsTable = pgTable(
  'fluid_prescriptions',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    kind: fluidPrescriptionKindEnum('kind').notNull(),
    ml: integer('ml'),
    note: text('note'),
    prescribedBy: uuid('prescribed_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('fluid_prescriptions_patient_created_idx').on(t.patientId, t.createdAt)],
);
