import type { FoodCategory, FoodNutrient, FoodVerificationStatus, ImportedFood, Language } from '@clinic/domain';

export type Food = {
  id: string;
  key: string;
  source: string;
  sourceVersion: string;
  sourceFoodId: number;
  sourceDescription: string;
  category: FoodCategory;
  state: ImportedFood['state'];
  verificationStatus: FoodVerificationStatus;
  verifiedBy: string | null;
  verifiedAt: Date | null;
  names: Record<Language, string>;
  /** Only reported nutrients; an absent key is unknown. */
  per100g: Partial<Record<FoodNutrient, number>>;
  createdAt: Date;
};

export const FOOD_REPOSITORY = Symbol('FOOD_REPOSITORY');

export interface FoodRepository {
  /**
   * Insert foods not yet present (same source, version and source id); existing ones are
   * left untouched, verification included. Returns how many were inserted.
   */
  insertMissing(foods: Food[]): Promise<number>;
  findById(id: string): Promise<Food | null>;
  /** Clinician verification (CLAUDE.md §9). `keys` empty = every food. Returns how many changed. */
  setVerification(keys: string[], status: 'verified' | 'rejected', by: string, now: Date): Promise<number>;
  findByIds(ids: string[]): Promise<Food[]>;
  /** By readable key (any source version; newest first). */
  findByKeys(keys: string[]): Promise<Food[]>;
  /** Name match in any language (case-insensitive), optional category, ordered by name. */
  search(query: { text?: string; category?: FoodCategory; limit: number }): Promise<Food[]>;
}
