import { randomUUID } from 'node:crypto';

// Body weight history (CLAUDE.md §6, §15 `weight_records`). Insert only (medical fact):
// a correction is a new record; the newest record of a day is that day's weight.

export type WeightRow = { id: string; patientId: string; enteredBy: string; createdAt: Date; weightKg: number; measuredOn: string };

export function newWeightRecord(data: { weightKg: number; measuredOn: string }, meta: { patientId: string; enteredBy: string }, now: Date): WeightRow {
  return { ...data, ...meta, id: randomUUID(), createdAt: now };
}

export const WEIGHT_REPOSITORY = Symbol('WEIGHT_REPOSITORY');

export interface WeightRepository {
  insert(row: WeightRow): Promise<void>;
  /** Current record per day (newest wins), oldest day first. */
  byDay(patientId: string): Promise<WeightRow[]>;
}
