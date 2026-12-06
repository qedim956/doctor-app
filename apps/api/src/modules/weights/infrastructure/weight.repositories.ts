import { Inject, Injectable } from '@nestjs/common';
import { asc, desc, eq } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { WeightRepository, WeightRow } from '../domain/weight-record.js';
import { weightRecordsTable } from './weights.table.js';

@Injectable()
export class DrizzleWeightRepository implements WeightRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(row: WeightRow) {
    await this.db.insert(weightRecordsTable).values(row);
  }

  async byDay(patientId: string) {
    // DISTINCT ON: newest record per day is that day's weight.
    return this.db
      .selectDistinctOn([weightRecordsTable.measuredOn])
      .from(weightRecordsTable)
      .where(eq(weightRecordsTable.patientId, patientId))
      .orderBy(asc(weightRecordsTable.measuredOn), desc(weightRecordsTable.createdAt));
  }
}

/** Test double with the same semantics. */
export class InMemoryWeightRepository implements WeightRepository {
  readonly rows: WeightRow[] = [];

  async insert(row: WeightRow) {
    this.rows.push(row);
  }

  async byDay(patientId: string) {
    const current = new Map<string, WeightRow>();
    for (const r of this.rows.filter((x) => x.patientId === patientId)) {
      const prev = current.get(r.measuredOn);
      if (!prev || r.createdAt.getTime() >= prev.createdAt.getTime()) current.set(r.measuredOn, r);
    }
    return [...current.values()].sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
  }
}
