import { Inject, Injectable } from '@nestjs/common';
import { asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { LANGUAGES } from '@clinic/domain';
import { type Db, DB } from '../../../db/db.module.js';
import type { RecipeRepository, StoredRecipe } from '../domain/recipe.js';
import { recipeIngredientsTable, recipesTable, recipeTranslationsTable } from './recipes.table.js';

@Injectable()
export class DrizzleRecipeRepository implements RecipeRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertIfMissing(r: StoredRecipe) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(recipesTable)
        .values({
          id: r.id,
          key: r.key,
          version: r.version,
          status: r.status,
          source: r.source,
          approvedBy: r.approvedBy,
          category: r.category,
          servings: r.servings,
          waterMl: r.waterMl,
          cookedWeightG: r.cookedWeightG,
          preparation: r.preparation,
          note: r.note,
          createdAt: r.createdAt,
        })
        .onConflictDoNothing()
        .returning({ id: recipesTable.id });
      if (rows.length === 0) return false;
      await tx.insert(recipeTranslationsTable).values(LANGUAGES.map((language) => ({ recipeId: r.id, language, name: r.names[language] })));
      await tx.insert(recipeIngredientsTable).values(r.ingredients.map((i) => ({ recipeId: r.id, ...i })));
      return true;
    });
  }

  async findById(id: string) {
    return (await this.load(eq(recipesTable.id, id)))[0] ?? null;
  }

  async listLatest() {
    const all = await this.load(undefined);
    const latest = new Map<string, StoredRecipe>();
    for (const r of all) {
      const cur = latest.get(r.key);
      if (!cur || r.version > cur.version) latest.set(r.key, r);
    }
    return [...latest.values()].sort((a, b) => a.names.az.localeCompare(b.names.az));
  }

  private async load(where: SQL | undefined): Promise<StoredRecipe[]> {
    const rows = await this.db.select().from(recipesTable).where(where).orderBy(asc(recipesTable.key), desc(recipesTable.version));
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [names, ingredients] = await Promise.all([
      this.db.select().from(recipeTranslationsTable).where(inArray(recipeTranslationsTable.recipeId, ids)),
      this.db
        .select()
        .from(recipeIngredientsTable)
        .where(inArray(recipeIngredientsTable.recipeId, ids))
        .orderBy(asc(recipeIngredientsTable.position)),
    ]);
    return rows.map((r) => {
      const name = (language: string) => names.find((n) => n.recipeId === r.id && n.language === language)?.name ?? '';
      return {
        ...r,
        names: { az: name('az'), ru: name('ru'), en: name('en') },
        ingredients: ingredients
          .filter((i) => i.recipeId === r.id)
          .map((i) => ({ position: i.position, foodId: i.foodId, grams: i.grams })),
      };
    });
  }
}

/** Test double. */
export class InMemoryRecipeRepository implements RecipeRepository {
  readonly rows: StoredRecipe[] = [];
  async insertIfMissing(r: StoredRecipe) {
    if (this.rows.some((x) => x.key === r.key && x.version === r.version)) return false;
    this.rows.push(r);
    return true;
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async listLatest() {
    const latest = new Map<string, StoredRecipe>();
    for (const r of this.rows) {
      const cur = latest.get(r.key);
      if (!cur || r.version > cur.version) latest.set(r.key, r);
    }
    return [...latest.values()].sort((a, b) => a.names.az.localeCompare(b.names.az));
  }
}
