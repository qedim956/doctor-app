import { randomUUID } from 'node:crypto';

// Hemodialysis records. Insert only (medical facts): a correction is a new record; for
// sessions the newest record of a date is the current one.

type Base = { id: string; patientId: string; enteredBy: string; createdAt: Date };

export type DryWeightRow = Base & { weightKg: number; effectiveFrom: string };
export type SessionRow = Base & { sessionDate: string; preWeightKg: number; postWeightKg: number | null; durationMinutes: number | null };
export type UrineOutputRow = Base & { volumeMl: number; periodHours: number; measuredOn: string };

export function newRecord<T extends object>(
  data: T,
  meta: { patientId: string; enteredBy: string },
  now: Date,
): T & Base {
  return { ...data, ...meta, id: randomUUID(), createdAt: now };
}

export const DIALYSIS_REPOSITORY = Symbol('DIALYSIS_REPOSITORY');

export interface DialysisRepository {
  insertDryWeight(row: DryWeightRow): Promise<void>;
  insertSession(row: SessionRow): Promise<void>;
  insertUrineOutput(row: UrineOutputRow): Promise<void>;
  dryWeights(patientId: string): Promise<DryWeightRow[]>;
  /** Current record per session date (newest wins), oldest date first. */
  sessions(patientId: string): Promise<SessionRow[]>;
  /** Newest measurement first. */
  urineOutputs(patientId: string): Promise<UrineOutputRow[]>;
}
