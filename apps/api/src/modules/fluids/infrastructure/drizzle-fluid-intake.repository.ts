import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, isNull, lt } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import { FluidIntake } from '../domain/fluid-intake.js';
import type { FluidIntakeRepository, FluidIntakeVoid } from '../domain/fluid-intake.repository.js';
import { fluidIntakeVoidsTable } from './fluid-intake-voids.table.js';
import { fluidIntakesTable } from './fluid-intakes.table.js';

@Injectable()
export class DrizzleFluidIntakeRepository implements FluidIntakeRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async save(intake: FluidIntake): Promise<void> {
    await this.db.insert(fluidIntakesTable).values(intake.toSnapshot());
  }

  async findById(id: string): Promise<FluidIntake | null> {
    const [row] = await this.db.select().from(fluidIntakesTable).where(eq(fluidIntakesTable.id, id)).limit(1);
    return row ? FluidIntake.restore(row) : null;
  }

  async saveVoid(v: FluidIntakeVoid): Promise<void> {
    await this.db.insert(fluidIntakeVoidsTable).values(v).onConflictDoNothing();
  }

  async listByPatientBetween(patientId: string, start: Date, end: Date): Promise<FluidIntake[]> {
    // No function on consumed_at, so the (patient_id, consumed_at) index is used.
    // Anti-join: entries without a void row.
    const rows = await this.db
      .select({ intake: fluidIntakesTable })
      .from(fluidIntakesTable)
      .leftJoin(fluidIntakeVoidsTable, eq(fluidIntakeVoidsTable.intakeId, fluidIntakesTable.id))
      .where(
        and(
          eq(fluidIntakesTable.patientId, patientId),
          gte(fluidIntakesTable.consumedAt, start),
          lt(fluidIntakesTable.consumedAt, end),
          isNull(fluidIntakeVoidsTable.intakeId),
        ),
      )
      .orderBy(desc(fluidIntakesTable.consumedAt), desc(fluidIntakesTable.createdAt));
    return rows.map((r) => FluidIntake.restore(r.intake));
  }
}
