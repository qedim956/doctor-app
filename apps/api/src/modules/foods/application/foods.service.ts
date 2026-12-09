import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type FoodCategory, foodImportFileSchema, FOOD_NUTRIENT_KEYS, type FoodNutrient, msg } from '@clinic/domain';
import { DomainError, NotFoundError } from '../../../common/errors.js';
import { type Food, FOOD_REPOSITORY, type FoodRepository } from '../domain/food.js';

export const FOOD_SEARCH_MAX = 100;

/** Verified food database (CLAUDE.md §9). Values only from the documented source file. */
@Injectable()
export class FoodsService {
  constructor(@Inject(FOOD_REPOSITORY) private readonly repo: FoodRepository) {}

  /** CLI: import a source file (content/foods/foods.v*.json). New foods start as `pending`. */
  async import(raw: unknown, now: Date) {
    const parsed = foodImportFileSchema.safeParse(raw);
    if (!parsed.success) {
      throw new DomainError(`Qida faylı düzgün deyil: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    }
    const file = parsed.data;
    const foods: Food[] = file.foods.map((f) => {
      const per100g: Partial<Record<FoodNutrient, number>> = {};
      for (const k of FOOD_NUTRIENT_KEYS) {
        const v = f.per100g[k];
        if (v !== null) per100g[k] = v; // null = not reported: no row (unknown, never 0)
      }
      return {
        id: randomUUID(),
        key: f.key,
        source: file.source,
        sourceVersion: file.sourceVersion,
        sourceFoodId: f.fdcId,
        sourceDescription: f.sourceDescription,
        category: f.category,
        state: f.state,
        verificationStatus: 'pending',
        verifiedBy: null,
        verifiedAt: null,
        names: f.name,
        per100g,
        createdAt: now,
      };
    });
    const inserted = await this.repo.insertMissing(foods);
    return { total: foods.length, inserted, skipped: foods.length - inserted };
  }

  search(query: { text?: string; category?: FoodCategory; limit?: number }) {
    const text = query.text?.trim();
    return this.repo.search({
      text: text ? text : undefined,
      category: query.category,
      limit: Math.min(Math.max(query.limit ?? 50, 1), FOOD_SEARCH_MAX),
    });
  }

  /** Clinician verification of food records (CLI). `keys` empty = every food. */
  async verify(keys: string[], by: string, now: Date) {
    if (by.trim().length < 2) throw new DomainError('Təsdiq edənin adı lazımdır');
    return this.repo.setVerification(keys, 'verified', by.trim(), now);
  }

  /** Every verified food (meal-plan catalog). */
  async listVerified() {
    return (await this.repo.search({ limit: 100_000 })).filter((f) => f.verificationStatus === 'verified');
  }

  findByIds(ids: string[]) {
    return this.repo.findByIds([...new Set(ids)]);
  }

  findByKeys(keys: string[]) {
    return this.repo.findByKeys([...new Set(keys)]);
  }

  async get(id: string) {
    const food = await this.repo.findById(id);
    if (!food) throw new NotFoundError(msg('food_not_found'));
    return food;
  }
}
