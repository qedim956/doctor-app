import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, gt, gte, inArray, ne, or } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { GenerationResult, MealPlanRepository, MealPlanReview, StoredMealPlan } from '../domain/meal-plan.js';
import { mealPlanReviewsTable, mealPlansTable } from './meal-plans.table.js';

const latestPerPlan = (reviews: MealPlanReview[]) => {
  const map = new Map<string, MealPlanReview>();
  for (const r of reviews) {
    const cur = map.get(r.planId);
    if (!cur || r.createdAt > cur.createdAt) map.set(r.planId, r);
  }
  return map;
};

@Injectable()
export class DrizzleMealPlanRepository implements MealPlanRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(plan: StoredMealPlan) {
    await this.db.insert(mealPlansTable).values(plan);
  }
  async finish(id: string, result: GenerationResult) {
    await this.db.update(mealPlansTable).set(result).where(eq(mealPlansTable.id, id));
  }
  async findById(id: string) {
    const [row] = await this.db.select().from(mealPlansTable).where(eq(mealPlansTable.id, id));
    return row ?? null;
  }
  async listByPatient(patientId: string, limit: number) {
    return this.db.select().from(mealPlansTable).where(eq(mealPlansTable.patientId, patientId)).orderBy(desc(mealPlansTable.createdAt)).limit(limit);
  }
  async countSince(patientId: string, since: Date) {
    const [row] = await this.db
      .select({ n: count() })
      .from(mealPlansTable)
      .where(
        and(
          eq(mealPlansTable.patientId, patientId),
          gte(mealPlansTable.createdAt, since),
          or(ne(mealPlansTable.generation, 'failed'), gt(mealPlansTable.inputTokens, 0)),
        ),
      );
    return row?.n ?? 0;
  }
  async insertReview(review: MealPlanReview) {
    await this.db.insert(mealPlanReviewsTable).values(review);
  }
  async latestReviews(planIds: string[]) {
    if (planIds.length === 0) return new Map<string, MealPlanReview>();
    const rows = await this.db.select().from(mealPlanReviewsTable).where(inArray(mealPlanReviewsTable.planId, planIds));
    return latestPerPlan(rows);
  }
}

export class InMemoryMealPlanRepository implements MealPlanRepository {
  readonly plans: StoredMealPlan[] = [];
  readonly reviews: MealPlanReview[] = [];
  async insert(plan: StoredMealPlan) {
    this.plans.push({ ...plan });
  }
  async finish(id: string, result: GenerationResult) {
    const p = this.plans.find((x) => x.id === id);
    if (p) Object.assign(p, result);
  }
  async findById(id: string) {
    return this.plans.find((p) => p.id === id) ?? null;
  }
  async listByPatient(patientId: string, limit: number) {
    return this.plans
      .filter((p) => p.patientId === patientId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }
  async countSince(patientId: string, since: Date) {
    return this.plans.filter(
      (p) => p.patientId === patientId && p.createdAt >= since && (p.generation !== 'failed' || (p.inputTokens ?? 0) > 0),
    ).length;
  }
  async insertReview(review: MealPlanReview) {
    this.reviews.push(review);
  }
  async latestReviews(planIds: string[]) {
    return latestPerPlan(this.reviews.filter((r) => planIds.includes(r.planId)));
  }
}
