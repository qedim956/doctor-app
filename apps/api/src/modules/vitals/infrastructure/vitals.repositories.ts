import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { PageQuery } from '@clinic/domain';
import { afterCursor, newestFirst, pageInMemory } from '../../../common/keyset.js';
import { type Db, DB } from '../../../db/db.module.js';
import type { BloodPressureRow, GlucoseRow, UrinePhRow, VitalsRepository } from '../domain/vital-records.js';
import { bloodPressureRecordsTable, glucoseRecordsTable, urinePhRecordsTable } from './vitals.table.js';

@Injectable()
export class DrizzleVitalsRepository implements VitalsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertBloodPressure(row: BloodPressureRow) {
    await this.db.insert(bloodPressureRecordsTable).values(row);
  }
  async insertGlucose(row: GlucoseRow) {
    await this.db.insert(glucoseRecordsTable).values(row);
  }
  async bloodPressure(patientId: string, page: PageQuery) {
    const t = bloodPressureRecordsTable;
    return this.db
      .select()
      .from(t)
      .where(and(eq(t.patientId, patientId), afterCursor(t.measuredAt, t.id, page.cursor, (s) => new Date(s))))
      .orderBy(...newestFirst(t.measuredAt, t.id))
      .limit(page.limit + 1);
  }
  async glucose(patientId: string, page: PageQuery) {
    const t = glucoseRecordsTable;
    return this.db
      .select()
      .from(t)
      .where(and(eq(t.patientId, patientId), afterCursor(t.measuredAt, t.id, page.cursor, (s) => new Date(s))))
      .orderBy(...newestFirst(t.measuredAt, t.id))
      .limit(page.limit + 1);
  }
  async insertUrinePh(row: UrinePhRow) {
    await this.db.insert(urinePhRecordsTable).values(row);
  }
  async urinePh(patientId: string, page: PageQuery) {
    const t = urinePhRecordsTable;
    return this.db
      .select()
      .from(t)
      .where(and(eq(t.patientId, patientId), afterCursor(t.measuredAt, t.id, page.cursor, (s) => new Date(s))))
      .orderBy(...newestFirst(t.measuredAt, t.id))
      .limit(page.limit + 1);
  }
}

/** Test double with the same semantics. */
export class InMemoryVitalsRepository implements VitalsRepository {
  readonly bp: BloodPressureRow[] = [];
  readonly glu: GlucoseRow[] = [];
  readonly ph: UrinePhRow[] = [];

  async insertBloodPressure(row: BloodPressureRow) {
    this.bp.push(row);
  }
  async insertGlucose(row: GlucoseRow) {
    this.glu.push(row);
  }
  async bloodPressure(patientId: string, page: PageQuery) {
    return pageInMemory(this.bp.filter((r) => r.patientId === patientId), (r) => r.measuredAt.toISOString(), page.cursor, page.limit);
  }
  async glucose(patientId: string, page: PageQuery) {
    return pageInMemory(this.glu.filter((r) => r.patientId === patientId), (r) => r.measuredAt.toISOString(), page.cursor, page.limit);
  }
  async insertUrinePh(row: UrinePhRow) {
    this.ph.push(row);
  }
  async urinePh(patientId: string, page: PageQuery) {
    return pageInMemory(this.ph.filter((r) => r.patientId === patientId), (r) => r.measuredAt.toISOString(), page.cursor, page.limit);
  }
}
