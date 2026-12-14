import { Inject, Injectable } from '@nestjs/common';
import { asc, desc, eq } from 'drizzle-orm';
import { STONE_FINDINGS, type StoneFinding } from '@clinic/domain';
import { type Db, DB } from '../../../db/db.module.js';
import type { StoneFindingRow, StonePanelRow, StoneRepository } from '../domain/stone-records.js';
import { stoneFindingsTable, stoneUrinePanelsTable } from './stones.table.js';

const isFinding = (v: string): v is StoneFinding => (STONE_FINDINGS as readonly string[]).includes(v);

@Injectable()
export class DrizzleStoneRepository implements StoneRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertPanel(row: StonePanelRow) {
    await this.db.insert(stoneUrinePanelsTable).values(row);
  }

  async insertFinding(row: StoneFindingRow) {
    await this.db.insert(stoneFindingsTable).values(row);
  }

  async panels(patientId: string) {
    return this.db
      .select()
      .from(stoneUrinePanelsTable)
      .where(eq(stoneUrinePanelsTable.patientId, patientId))
      .orderBy(desc(stoneUrinePanelsTable.collectedOn), desc(stoneUrinePanelsTable.createdAt));
  }

  async currentFindings(patientId: string) {
    // DISTINCT ON: the newest record per finding is its current state.
    const rows = await this.db
      .selectDistinctOn([stoneFindingsTable.finding])
      .from(stoneFindingsTable)
      .where(eq(stoneFindingsTable.patientId, patientId))
      .orderBy(asc(stoneFindingsTable.finding), desc(stoneFindingsTable.createdAt));
    return rows.flatMap((r) => (isFinding(r.finding) ? [{ ...r, finding: r.finding }] : []));
  }
}

/** Test double with the same semantics. */
export class InMemoryStoneRepository implements StoneRepository {
  readonly panelRows: StonePanelRow[] = [];
  readonly findingRows: StoneFindingRow[] = [];

  async insertPanel(row: StonePanelRow) {
    this.panelRows.push(row);
  }

  async insertFinding(row: StoneFindingRow) {
    this.findingRows.push(row);
  }

  async panels(patientId: string) {
    return this.panelRows
      .filter((r) => r.patientId === patientId)
      .sort((a, b) => b.collectedOn.localeCompare(a.collectedOn) || b.createdAt.getTime() - a.createdAt.getTime());
  }

  async currentFindings(patientId: string) {
    const current = new Map<string, StoneFindingRow>();
    for (const r of this.findingRows.filter((x) => x.patientId === patientId)) {
      const prev = current.get(r.finding);
      if (!prev || r.createdAt.getTime() >= prev.createdAt.getTime()) current.set(r.finding, r);
    }
    return [...current.values()].sort((a, b) => a.finding.localeCompare(b.finding));
  }
}
