import { Inject, Injectable } from '@nestjs/common';
import { asc, desc, eq } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type {
  DialysisRepository,
  DryWeightRow,
  SessionRow,
  UrineOutputRow,
} from '../domain/dialysis-records.js';
import { dialysisSessionsTable, dryWeightRecordsTable, urineOutputRecordsTable } from './dialysis.table.js';

@Injectable()
export class DrizzleDialysisRepository implements DialysisRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertDryWeight(row: DryWeightRow) {
    await this.db.insert(dryWeightRecordsTable).values(row);
  }
  async insertSession(row: SessionRow) {
    await this.db.insert(dialysisSessionsTable).values(row);
  }
  async insertUrineOutput(row: UrineOutputRow) {
    await this.db.insert(urineOutputRecordsTable).values(row);
  }

  async dryWeights(patientId: string) {
    return this.db
      .select()
      .from(dryWeightRecordsTable)
      .where(eq(dryWeightRecordsTable.patientId, patientId))
      .orderBy(desc(dryWeightRecordsTable.effectiveFrom), desc(dryWeightRecordsTable.createdAt));
  }

  async sessions(patientId: string) {
    // DISTINCT ON: newest record per session date is the current one.
    return this.db
      .selectDistinctOn([dialysisSessionsTable.sessionDate])
      .from(dialysisSessionsTable)
      .where(eq(dialysisSessionsTable.patientId, patientId))
      .orderBy(asc(dialysisSessionsTable.sessionDate), desc(dialysisSessionsTable.createdAt));
  }

  async urineOutputs(patientId: string) {
    return this.db
      .select()
      .from(urineOutputRecordsTable)
      .where(eq(urineOutputRecordsTable.patientId, patientId))
      .orderBy(desc(urineOutputRecordsTable.measuredOn), desc(urineOutputRecordsTable.createdAt));
  }
}

/** Test double with the same semantics. */
export class InMemoryDialysisRepository implements DialysisRepository {
  readonly dry: DryWeightRow[] = [];
  readonly sess: SessionRow[] = [];
  readonly urine: UrineOutputRow[] = [];

  async insertDryWeight(row: DryWeightRow) {
    this.dry.push(row);
  }
  async insertSession(row: SessionRow) {
    this.sess.push(row);
  }
  async insertUrineOutput(row: UrineOutputRow) {
    this.urine.push(row);
  }
  async dryWeights(patientId: string) {
    return this.dry
      .filter((r) => r.patientId === patientId)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt.getTime() - a.createdAt.getTime());
  }
  async sessions(patientId: string) {
    const current = new Map<string, SessionRow>();
    for (const r of this.sess.filter((x) => x.patientId === patientId)) {
      const prev = current.get(r.sessionDate);
      if (!prev || r.createdAt.getTime() >= prev.createdAt.getTime()) current.set(r.sessionDate, r);
    }
    return [...current.values()].sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));
  }
  async urineOutputs(patientId: string) {
    return this.urine
      .filter((r) => r.patientId === patientId)
      .sort((a, b) => b.measuredOn.localeCompare(a.measuredOn) || b.createdAt.getTime() - a.createdAt.getTime());
  }
}
