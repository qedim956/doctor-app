import { index, integer, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { NUTRIENT_PRESCRIPTION_NUTRIENTS } from '@clinic/domain';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

export const prescribedNutrientEnum = pgEnum('prescribed_nutrient', NUTRIENT_PRESCRIPTION_NUTRIENTS);

/**
 * Doctor's daily limit for potassium / phosphorus. Insert only; the newest row per nutrient
 * is current; `max_mg` null = withdrawn.
 */
export const nutrientPrescriptionsTable = pgTable(
  'nutrient_prescriptions',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    nutrient: prescribedNutrientEnum('nutrient').notNull(),
    maxMg: integer('max_mg'),
    prescribedBy: uuid('prescribed_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('nutrient_prescriptions_patient_idx').on(t.patientId, t.nutrient, t.createdAt)],
);
