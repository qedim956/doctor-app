import type { AiMealPlan, DayTotals, MealPlanOutcome, MealPhoto, MealType, NutrientTarget, PlanFinding, PlanValues, ShoppingLine } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';

export type TargetsSnapshot = {
  /** Reference the targets came from; absent on plans made before nutrition-guidelines (2026-12-05). */
  rulesetKey?: string;
  status: string;
  targets: NutrientTarget[];
  rulesetVersion: number;
  engineVersion: number;
};

export type ResolvedItem = {
  ref: string;
  names: { az: string; ru: string; en: string };
  amount: number;
  unit: 'serving' | 'g';
  /** This item's share (amount applied), from the database at generation time. */
  values: PlanValues;
  /** Raw foods to buy for this item (schema 2+); absent on older plans. */
  buy?: ShoppingLine[];
};
export type ResolvedDay = {
  day: number;
  /** dish / photo / steps: schema 2+; absent on older plans. */
  meals: Array<{ mealType: MealType; note: string; dishId?: string; fluidMl?: number; dish?: string; photo?: MealPhoto; steps?: string[]; items: ResolvedItem[] }>;
};

export type StoredMealPlan = {
  id: string;
  patientId: string;
  requestedBy: string;
  generation: 'generating' | 'done' | 'failed';
  errorCode: string | null;
  outcome: MealPlanOutcome | null;
  plan: AiMealPlan | null;
  resolved: ResolvedDay[] | null;
  totals: DayTotals[] | null;
  findings: PlanFinding[] | null;
  targets: TargetsSnapshot;
  model: string | null;
  promptVersion: string;
  schemaVersion: number;
  validationRulesetVersion: number;
  attempts: number;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: Date;
  finishedAt: Date | null;
};

export type MealPlanReview = {
  id: string;
  planId: string;
  decision: 'approved' | 'rejected';
  note: string | null;
  reviewedBy: string;
  createdAt: Date;
};

/** A patient's dish swap in an approved plan (decision 2026-12-19). Insert only; applied in order. */
export type MealPlanSwap = {
  id: string;
  planId: string;
  day: number;
  mealIndex: number;
  fromDishId: string | null;
  toDishId: string;
  portion: number;
  /** The new meal as validated (references and amounts) and as shown (names, values). */
  planMeal: AiMealPlan['days'][number]['meals'][number];
  resolvedMeal: ResolvedDay['meals'][number];
  /** Whole-plan result after this swap. */
  outcome: MealPlanOutcome;
  totals: DayTotals[];
  findings: PlanFinding[];
  swappedBy: string;
  createdAt: Date;
};

export type GenerationResult = Pick<
  StoredMealPlan,
  'generation' | 'errorCode' | 'outcome' | 'plan' | 'resolved' | 'totals' | 'findings' | 'model' | 'attempts' | 'inputTokens' | 'outputTokens' | 'finishedAt'
>;

export const MEAL_PLAN_REPOSITORY = Symbol('MEAL_PLAN_REPOSITORY');
export interface MealPlanRepository {
  insert(plan: StoredMealPlan): Promise<void>;
  /** Written once when the generation job ends. */
  finish(id: string, result: GenerationResult): Promise<void>;
  findById(id: string): Promise<StoredMealPlan | null>;
  listByPatient(patientId: string, limit: number): Promise<StoredMealPlan[]>;
  /** Plans that reached the LLM since `since` (a failure before any call costs nothing and is not counted). */
  countSince(patientId: string, since: Date): Promise<number>;
  insertReview(review: MealPlanReview): Promise<void>;
  /** Latest review per plan. */
  latestReviews(planIds: string[]): Promise<Map<string, MealPlanReview>>;
  insertSwap(swap: MealPlanSwap): Promise<void>;
  /** Oldest first. */
  listSwaps(planId: string): Promise<MealPlanSwap[]>;
}

/** One proposal from the LLM. `raw` is untrusted until it passes the schema. */
export type ProviderResult = { raw: unknown; model: string; inputTokens: number; outputTokens: number };

export const MEAL_PLAN_PROVIDER = Symbol('MEAL_PLAN_PROVIDER');
export interface MealPlanProvider {
  propose(input: { system: string; user: string }): Promise<ProviderResult>;
}

/** Provider failure with a stable code for clients (CLAUDE.md §10: clear error, keep approved plans). */
export class AiProviderError extends DomainError {
  constructor(
    message: string,
    override readonly code: 'ai_not_configured' | 'ai_unavailable' | 'ai_refused' | 'ai_truncated',
  ) {
    super(message);
  }
}

export class MealPlanError extends DomainError {
  constructor(
    message: string,
    override readonly code: string,
  ) {
    super(message);
  }
}
