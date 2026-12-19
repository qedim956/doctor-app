import type { FoodLogSource, MealType, PlanValues } from '@clinic/domain';

/** One diary entry with the names and values as they were in the database when written. */
export type FoodLogEntry = {
  id: string;
  patientId: string;
  eatenAt: Date;
  mealType: MealType;
  ref: string;
  names: { az: string; ru: string; en: string };
  amount: number;
  unit: 'serving' | 'g';
  /** For this amount; null = unknown. */
  values: PlanValues;
  /** Water in this amount (mL) at the time of writing; null = unknown (recipes, foods without data). */
  waterMl: number | null;
  source: FoodLogSource;
  planId: string | null;
  createdBy: string;
  createdAt: Date;
};

export const FOOD_LOG_REPOSITORY = Symbol('FOOD_LOG_REPOSITORY');
export interface FoodLogRepository {
  insert(entry: FoodLogEntry): Promise<void>;
  findById(id: string): Promise<FoodLogEntry | null>;
  /** Idempotent: a second void of the same entry is ignored. */
  insertVoid(v: { entryId: string; voidedBy: string; voidedAt: Date }): Promise<void>;
  /** Entries not voided, eaten in [start, end). */
  listBetween(patientId: string, start: Date, end: Date): Promise<FoodLogEntry[]>;
  /** Newest non-voided entries (for "eat again"). */
  listRecent(patientId: string, limit: number): Promise<FoodLogEntry[]>;
}
