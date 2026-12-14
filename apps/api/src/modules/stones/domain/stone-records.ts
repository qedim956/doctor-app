import { randomUUID } from 'node:crypto';
import type { StoneFinding, StoneUrinePanelValues } from '@clinic/domain';

// Kidney stones (CLAUDE.md §6): 24-h urine panels and doctor-confirmed findings.
// Insert only (medical facts): a correction is a new panel; a finding's newest record is its current state.

export type StonePanelRow = StoneUrinePanelValues & { id: string; patientId: string; enteredBy: string; createdAt: Date };
export type StoneFindingRow = { id: string; patientId: string; finding: StoneFinding; present: boolean; setBy: string; createdAt: Date };

export function newStonePanel(values: StoneUrinePanelValues, meta: { patientId: string; enteredBy: string }, now: Date): StonePanelRow {
  return { ...values, ...meta, id: randomUUID(), createdAt: now };
}

export function newStoneFinding(data: { finding: StoneFinding; present: boolean }, meta: { patientId: string; setBy: string }, now: Date): StoneFindingRow {
  return { ...data, ...meta, id: randomUUID(), createdAt: now };
}

export const STONE_REPOSITORY = Symbol('STONE_REPOSITORY');

export interface StoneRepository {
  insertPanel(row: StonePanelRow): Promise<void>;
  insertFinding(row: StoneFindingRow): Promise<void>;
  /** Newest collection first (then newest entry). */
  panels(patientId: string): Promise<StonePanelRow[]>;
  /** Newest record per finding. */
  currentFindings(patientId: string): Promise<StoneFindingRow[]>;
}
