import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, ilike, inArray, type SQL } from 'drizzle-orm';
import { FOOD_NUTRIENT_KEYS, FOOD_NUTRIENTS, type FoodCategory, type FoodNutrient, LANGUAGES } from '@clinic/domain';
import { type Db, DB } from '../../../db/db.module.js';
import type { Food, FoodRepository } from '../domain/food.js';
import { foodItemsTable, foodNutrientsTable, foodTranslationsTable } from './foods.table.js';

@Injectable()
export class DrizzleFoodRepository implements FoodRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertMissing(foods: Food[]) {
    let inserted = 0;
    await this.db.transaction(async (tx) => {
      for (const f of foods) {
        const rows = await tx
          .insert(foodItemsTable)
          .values({
            id: f.id,
            key: f.key,
            source: f.source,
            sourceVersion: f.sourceVersion,
            sourceFoodId: f.sourceFoodId,
            sourceDescription: f.sourceDescription,
            category: f.category,
            state: f.state,
            verificationStatus: f.verificationStatus,
            createdAt: f.createdAt,
          })
          .onConflictDoNothing()
          .returning({ id: foodItemsTable.id });
        if (rows.length === 0) continue;
        inserted++;
        await tx
          .insert(foodTranslationsTable)
          .values(LANGUAGES.map((language) => ({ foodId: f.id, language, name: f.names[language] })));
        const nutrients = FOOD_NUTRIENT_KEYS.flatMap((nutrient) => {
          const amount = f.per100g[nutrient];
          return amount === undefined ? [] : [{ foodId: f.id, nutrient, amountPer100g: amount, unit: FOOD_NUTRIENTS[nutrient] }];
        });
        if (nutrients.length > 0) await tx.insert(foodNutrientsTable).values(nutrients);
      }
    });
    return inserted;
  }

  async findById(id: string) {
    return (await this.load(eq(foodItemsTable.id, id)))[0] ?? null;
  }

  async setVerification(keys: string[], status: 'verified' | 'rejected', by: string, now: Date) {
    const rows = await this.db
      .update(foodItemsTable)
      .set({ verificationStatus: status, verifiedBy: by, verifiedAt: now })
      .where(keys.length ? inArray(foodItemsTable.key, keys) : undefined)
      .returning({ id: foodItemsTable.id });
    return rows.length;
  }

  async findByIds(ids: string[]) {
    return ids.length ? this.load(inArray(foodItemsTable.id, ids)) : [];
  }

  async findByKeys(keys: string[]) {
    return keys.length ? this.load(inArray(foodItemsTable.key, keys)) : [];
  }

  async search({ text, category, limit }: { text?: string; category?: FoodCategory; limit: number }) {
    const conditions: SQL[] = [];
    if (category) conditions.push(eq(foodItemsTable.category, category));
    if (text) {
      const ids = this.db
        .selectDistinct({ id: foodTranslationsTable.foodId })
        .from(foodTranslationsTable)
        .where(ilike(foodTranslationsTable.name, `%${text.replace(/[%_\\]/g, (c) => `\\${c}`)}%`));
      conditions.push(inArray(foodItemsTable.id, ids));
    }
    return this.load(conditions.length ? and(...conditions) : undefined, limit);
  }

  private async load(where: SQL | undefined, limit = 1000): Promise<Food[]> {
    const items = await this.db.select().from(foodItemsTable).where(where).orderBy(asc(foodItemsTable.key)).limit(limit);
    if (items.length === 0) return [];
    const ids = items.map((i) => i.id);
    const [names, nutrients] = await Promise.all([
      this.db.select().from(foodTranslationsTable).where(inArray(foodTranslationsTable.foodId, ids)),
      this.db.select().from(foodNutrientsTable).where(inArray(foodNutrientsTable.foodId, ids)),
    ]);
    return items.map((i) => {
      const name = (language: string) => names.find((n) => n.foodId === i.id && n.language === language)?.name ?? '';
      const per100g: Partial<Record<FoodNutrient, number>> = {};
      for (const n of nutrients) if (n.foodId === i.id && isNutrient(n.nutrient)) per100g[n.nutrient] = n.amountPer100g;
      return { ...i, names: { az: name('az'), ru: name('ru'), en: name('en') }, per100g };
    });
  }
}

function isNutrient(key: string): key is FoodNutrient {
  return key in FOOD_NUTRIENTS;
}

/** Test double. */
export class InMemoryFoodRepository implements FoodRepository {
  readonly rows: Food[] = [];
  async insertMissing(foods: Food[]) {
    let n = 0;
    for (const f of foods) {
      const exists = this.rows.some(
        (r) => r.source === f.source && r.sourceVersion === f.sourceVersion && r.sourceFoodId === f.sourceFoodId,
      );
      if (!exists) {
        this.rows.push(f);
        n++;
      }
    }
    return n;
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async setVerification(keys: string[], status: 'verified' | 'rejected', by: string, now: Date) {
    let n = 0;
    for (const r of this.rows) {
      if (keys.length && !keys.includes(r.key)) continue;
      r.verificationStatus = status;
      r.verifiedBy = by;
      r.verifiedAt = now;
      n++;
    }
    return n;
  }
  async findByIds(ids: string[]) {
    return this.rows.filter((r) => ids.includes(r.id));
  }
  async findByKeys(keys: string[]) {
    return this.rows.filter((r) => keys.includes(r.key));
  }
  async search({ text, category, limit }: { text?: string; category?: FoodCategory; limit: number }) {
    const t = text?.toLocaleLowerCase();
    return this.rows
      .filter((r) => (!category || r.category === category) && (!t || Object.values(r.names).some((n) => n.toLocaleLowerCase().includes(t))))
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(0, limit);
  }
}
