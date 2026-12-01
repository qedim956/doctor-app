import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import { fluidPrescriptionsTable } from './fluid-prescriptions.table.js';

export type FluidPrescriptionRow = {
  id: string;
  patientId: string;
  kind: 'minimum' | 'maximum' | 'cleared';
  ml: number | null;
  note: string | null;
  prescribedBy: string;
  createdAt: Date;
};

export function newPrescriptionRow(data: Omit<FluidPrescriptionRow, 'id' | 'createdAt'>, now: Date): FluidPrescriptionRow {
  return { ...data, id: randomUUID(), createdAt: now };
}

export const FLUID_PRESCRIPTION_REPOSITORY = Symbol('FLUID_PRESCRIPTION_REPOSITORY');

export interface FluidPrescriptionRepository {
  insert(row: FluidPrescriptionRow): Promise<void>;
  /** Newest row (current state), or null. */
  latest(patientId: string): Promise<FluidPrescriptionRow | null>;
}

@Injectable()
export class DrizzleFluidPrescriptionRepository implements FluidPrescriptionRepository {
  constructor(@Inject(DB) private readonly db: Db) {}
  async insert(row: FluidPrescriptionRow) {
    await this.db.insert(fluidPrescriptionsTable).values(row);
  }
  async latest(patientId: string) {
    const [row] = await this.db
      .select()
      .from(fluidPrescriptionsTable)
      .where(eq(fluidPrescriptionsTable.patientId, patientId))
      .orderBy(desc(fluidPrescriptionsTable.createdAt))
      .limit(1);
    return row ?? null;
  }
}

export class InMemoryFluidPrescriptionRepository implements FluidPrescriptionRepository {
  readonly rows: FluidPrescriptionRow[] = [];
  async insert(row: FluidPrescriptionRow) {
    this.rows.push(row);
  }
  async latest(patientId: string) {
    return (
      this.rows
        .filter((r) => r.patientId === patientId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
    );
  }
}
