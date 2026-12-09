import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { BloodPressureRow, GlucoseRow, VitalsRepository } from '../domain/vital-records.js';
import { bloodPressureRecordsTable, glucoseRecordsTable } from './vitals.table.js';

@Injectable()
export class DrizzleVitalsRepository implements VitalsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertBloodPressure(row: BloodPressureRow) {
    await this.db.insert(bloodPressureRecordsTable).values(row);
  }
  async insertGlucose(row: GlucoseRow) {
    await this.db.insert(glucoseRecordsTable).values(row);
  }
  async bloodPressure(patientId: string, limit: number) {
    return this.db
      .select()
      .from(bloodPressureRecordsTable)
      .where(eq(bloodPressureRecordsTable.patientId, patientId))
      .orderBy(desc(bloodPressureRecordsTable.measuredAt), desc(bloodPressureRecordsTable.createdAt))
      .limit(limit);
  }
  async glucose(patientId: string, limit: number) {
    return this.db
      .select()
      .from(glucoseRecordsTable)
      .where(eq(glucoseRecordsTable.patientId, patientId))
      .orderBy(desc(glucoseRecordsTable.measuredAt), desc(glucoseRecordsTable.createdAt))
      .limit(limit);
  }
}

/** Test double with the same semantics. */
export class InMemoryVitalsRepository implements VitalsRepository {
  readonly bp: BloodPressureRow[] = [];
  readonly glu: GlucoseRow[] = [];

  async insertBloodPressure(row: BloodPressureRow) {
    this.bp.push(row);
  }
  async insertGlucose(row: GlucoseRow) {
    this.glu.push(row);
  }
  private newest<T extends { patientId: string; measuredAt: Date; createdAt: Date }>(rows: T[], patientId: string, limit: number) {
    return rows
      .filter((r) => r.patientId === patientId)
      .sort((a, b) => b.measuredAt.getTime() - a.measuredAt.getTime() || b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }
  async bloodPressure(patientId: string, limit: number) {
    return this.newest(this.bp, patientId, limit);
  }
  async glucose(patientId: string, limit: number) {
    return this.newest(this.glu, patientId, limit);
  }
}
