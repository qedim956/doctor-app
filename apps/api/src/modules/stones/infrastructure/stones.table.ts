import { boolean, date, index, numeric, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { usersTable } from '../../auth/infrastructure/users.table.js';
import { patientsTable } from '../../patients/infrastructure/patients.table.js';

const mmol = (name: string) => numeric(name, { precision: 8, scale: 3, mode: 'number' });

/** 24-h urine panel (EAU Table 4.2 units: mmol/day; volume ml/day). Insert only; unknown values stay null. */
export const stoneUrinePanelsTable = pgTable(
  'stone_urine_panels',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    enteredBy: uuid('entered_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    collectedOn: date('collected_on', { mode: 'string' }).notNull(),
    volumeMl: numeric('volume_ml', { precision: 7, scale: 0, mode: 'number' }),
    calciumMmol: mmol('calcium_mmol'),
    oxalateMmol: mmol('oxalate_mmol'),
    uricAcidMmol: mmol('uric_acid_mmol'),
    citrateMmol: mmol('citrate_mmol'),
    magnesiumMmol: mmol('magnesium_mmol'),
    sodiumMmol: mmol('sodium_mmol'),
    phosphateMmol: mmol('phosphate_mmol'),
    cystineMmol: mmol('cystine_mmol'),
    ph: numeric('ph', { precision: 4, scale: 2, mode: 'number' }),
  },
  (t) => [index('stone_urine_panels_patient_idx').on(t.patientId, t.collectedOn)],
);

/** Doctor-confirmed stone findings and conditions. Insert only; the newest record per finding is current. */
export const stoneFindingsTable = pgTable(
  'stone_findings',
  {
    id: uuid('id').primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patientsTable.id),
    finding: varchar('finding', { length: 32 }).notNull(),
    present: boolean('present').notNull(),
    setBy: uuid('set_by')
      .notNull()
      .references(() => usersTable.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('stone_findings_patient_idx').on(t.patientId, t.finding, t.createdAt)],
);
