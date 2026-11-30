import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lt } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import { FluidIntake } from '../domain/fluid-intake.js';
import type { FluidIntakeRepository } from '../domain/fluid-intake.repository.js';
import { fluidIntakesTable } from './fluid-intakes.table.js';

@Injectable()
export class DrizzleFluidIntakeRepository implements FluidIntakeRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async save(intake: FluidIntake): Promise<void> {
    await this.db.insert(fluidIntakesTable).values(intake.toSnapshot());
  }

  async listByPatientBetween(patientId: string, start: Date, end: Date): Promise<FluidIntake[]> {
    // No function on consumed_at, so the (patient_id, consumed_at) index is used.
    const rows = await this.db
      .select()
      .from(fluidIntakesTable)
      .where(
        and(
          eq(fluidIntakesTable.patientId, patientId),
          gte(fluidIntakesTable.consumedAt, start),
          lt(fluidIntakesTable.consumedAt, end),
        ),
      )
      .orderBy(desc(fluidIntakesTable.consumedAt), desc(fluidIntakesTable.createdAt));
    return rows.map((row) => FluidIntake.restore(row));
  }
}
