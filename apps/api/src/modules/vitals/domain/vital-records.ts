import { randomUUID } from 'node:crypto';
import type { GlucoseContext, GlucoseUnit, PageQuery } from '@clinic/domain';

// Blood pressure and glucose self-monitoring (CLAUDE.md §6, §15 `glucose_records`).
// Insert only (medical facts); the value is stored as entered, with its unit.

type Base = { id: string; patientId: string; enteredBy: string; createdAt: Date; measuredAt: Date };

export type BloodPressureRow = Base & { systolic: number; diastolic: number; pulse: number | null };
export type GlucoseRow = Base & { value: number; unit: GlucoseUnit; context: GlucoseContext };
/** Home urine pH (test strip), kidney stones (owner 2026-12-20). */
export type UrinePhRow = Base & { value: number };

export function newVitalRecord<T extends object>(data: T, meta: { patientId: string; enteredBy: string; measuredAt: Date }, now: Date): T & Base {
  return { ...data, ...meta, id: randomUUID(), createdAt: now };
}

export const VITALS_REPOSITORY = Symbol('VITALS_REPOSITORY');

export interface VitalsRepository {
  insertBloodPressure(row: BloodPressureRow): Promise<void>;
  insertGlucose(row: GlucoseRow): Promise<void>;
  /** Newest measurement first, after the cursor; returns up to `limit + 1` rows (the extra one says "more"). */
  bloodPressure(patientId: string, page: PageQuery): Promise<BloodPressureRow[]>;
  /** Newest measurement first, after the cursor; up to `limit + 1` rows. */
  glucose(patientId: string, page: PageQuery): Promise<GlucoseRow[]>;
  insertUrinePh(row: UrinePhRow): Promise<void>;
  /** Newest measurement first, after the cursor; up to `limit + 1` rows. */
  urinePh(patientId: string, page: PageQuery): Promise<UrinePhRow[]>;
}
