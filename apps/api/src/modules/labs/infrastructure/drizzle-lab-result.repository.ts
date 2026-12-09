import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type { LabType, PageQuery } from '@clinic/domain';
import { afterCursor, newestFirst } from '../../../common/keyset.js';
import { type Db, DB } from '../../../db/db.module.js';
import { LabResult, type LabVerification } from '../domain/lab-result.js';
import type { LabResultRepository } from '../domain/lab-result.repository.js';
import { labResultVerificationsTable } from './lab-result-verifications.table.js';
import { labResultsTable } from './lab-results.table.js';

type Row = { result: typeof labResultsTable.$inferSelect; verification: LabVerification | null };

const toEntity = (r: Row) => LabResult.restore(r.result, r.verification);

@Injectable()
export class DrizzleLabResultRepository implements LabResultRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async save(result: LabResult): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.insert(labResultsTable).values(result.toSnapshot());
      if (result.verification) await tx.insert(labResultVerificationsTable).values(result.verification);
    });
  }

  async findById(id: string): Promise<LabResult | null> {
    const [row] = await this.select().where(eq(labResultsTable.id, id)).limit(1);
    return row ? toEntity(row) : null;
  }

  async saveVerification(verification: LabVerification): Promise<void> {
    await this.db.insert(labResultVerificationsTable).values(verification).onConflictDoNothing();
  }

  async listByPatient(patientId: string, page: PageQuery, type?: LabType): Promise<LabResult[]> {
    const t = labResultsTable;
    const rows = await this.select()
      .where(and(eq(t.patientId, patientId), type ? eq(t.type, type) : undefined, afterCursor(t.takenAt, t.id, page.cursor, (s) => new Date(s))))
      .orderBy(...newestFirst(t.takenAt, t.id))
      .limit(page.limit + 1);
    return rows.map(toEntity);
  }

  async latestByPatient(patientId: string): Promise<LabResult[]> {
    const rows = await this.db
      .selectDistinctOn([labResultsTable.type], {
        result: labResultsTable,
        verification: labResultVerificationsTable,
      })
      .from(labResultsTable)
      .leftJoin(labResultVerificationsTable, eq(labResultVerificationsTable.labResultId, labResultsTable.id))
      .where(eq(labResultsTable.patientId, patientId))
      .orderBy(labResultsTable.type, desc(labResultsTable.takenAt), desc(labResultsTable.createdAt));
    return rows.map(toEntity);
  }

  private select() {
    return this.db
      .select({ result: labResultsTable, verification: labResultVerificationsTable })
      .from(labResultsTable)
      .leftJoin(labResultVerificationsTable, eq(labResultVerificationsTable.labResultId, labResultsTable.id))
      .$dynamic();
  }
}
