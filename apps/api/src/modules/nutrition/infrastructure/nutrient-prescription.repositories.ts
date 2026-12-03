import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import { nutrientPrescriptionsTable } from './nutrient-prescriptions.table.js';

export type PrescribedNutrient = 'potassium' | 'phosphorus';
export type NutrientPrescriptionRow = {
  id: string;
  patientId: string;
  nutrient: PrescribedNutrient;
  maxMg: number | null;
  prescribedBy: string;
  createdAt: Date;
};

export const newNutrientPrescription = (data: Omit<NutrientPrescriptionRow, 'id' | 'createdAt'>, now: Date): NutrientPrescriptionRow => ({
  ...data,
  id: randomUUID(),
  createdAt: now,
});

export const NUTRIENT_PRESCRIPTION_REPOSITORY = Symbol('NUTRIENT_PRESCRIPTION_REPOSITORY');

export interface NutrientPrescriptionRepository {
  insert(row: NutrientPrescriptionRow): Promise<void>;
  /** Current limit (mg) per nutrient; null when none or withdrawn. */
  current(patientId: string): Promise<Record<PrescribedNutrient, number | null>>;
}

@Injectable()
export class DrizzleNutrientPrescriptionRepository implements NutrientPrescriptionRepository {
  constructor(@Inject(DB) private readonly db: Db) {}
  async insert(row: NutrientPrescriptionRow) {
    await this.db.insert(nutrientPrescriptionsTable).values(row);
  }
  async current(patientId: string) {
    const latest = async (nutrient: PrescribedNutrient) => {
      const [row] = await this.db
        .select({ maxMg: nutrientPrescriptionsTable.maxMg })
        .from(nutrientPrescriptionsTable)
        .where(and(eq(nutrientPrescriptionsTable.patientId, patientId), eq(nutrientPrescriptionsTable.nutrient, nutrient)))
        .orderBy(desc(nutrientPrescriptionsTable.createdAt))
        .limit(1);
      return row?.maxMg ?? null;
    };
    const [potassium, phosphorus] = await Promise.all([latest('potassium'), latest('phosphorus')]);
    return { potassium, phosphorus };
  }
}

export class InMemoryNutrientPrescriptionRepository implements NutrientPrescriptionRepository {
  readonly rows: NutrientPrescriptionRow[] = [];
  async insert(row: NutrientPrescriptionRow) {
    this.rows.push(row);
  }
  async current(patientId: string) {
    const latest = (n: PrescribedNutrient) =>
      this.rows
        .filter((r) => r.patientId === patientId && r.nutrient === n)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]?.maxMg ?? null;
    return { potassium: latest('potassium'), phosphorus: latest('phosphorus') };
  }
}
