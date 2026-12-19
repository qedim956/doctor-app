import { boolean, index, numeric, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { INDIVIDUAL_TARGET_NUTRIENTS, TRANSPLANT_PHASES } from '@clinic/domain';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

export const individualTargetNutrientEnum = pgEnum('individual_target_nutrient', INDIVIDUAL_TARGET_NUTRIENTS);
export const transplantPhaseEnum = pgEnum('transplant_phase', TRANSPLANT_PHASES);

/** Doctor's individual protein / energy target per kg. Insert only; newest row per nutrient is current; null range = withdrawn. */
export const individualNutrientTargetsTable = pgTable(
  'individual_nutrient_targets',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    nutrient: individualTargetNutrientEnum('nutrient').notNull(),
    minPerKg: numeric('min_per_kg', { precision: 5, scale: 2, mode: 'number' }),
    maxPerKg: numeric('max_per_kg', { precision: 5, scale: 2, mode: 'number' }),
    note: text('note'),
    /** A prescription-only range of the approved reference, when prescribed as it is (owner 2026-12-20). */
    ruleId: text('rule_id'),
    /** VLPD: keto-acid analogues confirmed as prescribed. */
    ketoAnalogues: boolean('keto_analogues'),
    prescribedBy: uuid('prescribed_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('individual_nutrient_targets_patient_idx').on(t.patientId, t.nutrient, t.createdAt)],
);

/** Kidney transplant phase set by the doctor. Insert only; the newest row is current. */
export const transplantPhasesTable = pgTable(
  'transplant_phases',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    phase: transplantPhaseEnum('phase').notNull(),
    note: text('note'),
    setBy: uuid('set_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('transplant_phases_patient_idx').on(t.patientId, t.createdAt)],
);
