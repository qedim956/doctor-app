import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type AiMealPlan,
  aiMealPlanSchema,
  type Answer,
  type CatalogEntry,
  isAnimalCategory,
  MEAL_PLAN_SCHEMA_VERSION,
  type MealValidationRuleset,
  PLAN_NUTRIENTS,
  type PlanFinding,
  planGenerationBlock,
  type PlanValues,
  validateMealPlan,
} from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { FoodsService } from '../../foods/application/foods.service.js';
import { NutrientTargetsService } from '../../nutrition/application/nutrient-targets.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import { RecipesService } from '../../recipes/application/recipes.service.js';
import {
  AiProviderError,
  MEAL_PLAN_PROVIDER,
  MEAL_PLAN_REPOSITORY,
  MealPlanError,
  type MealPlanProvider,
  type MealPlanRepository,
  type MealPlanReview,
  type ResolvedDay,
  type StoredMealPlan,
  type TargetsSnapshot,
} from '../domain/meal-plan.js';

export const MEAL_VALIDATION_RULESET = Symbol('MEAL_VALIDATION_RULESET');
export const MEAL_PLAN_PROMPT = Symbol('MEAL_PLAN_PROMPT');
export type MealPlanPrompt = { version: string; text: string };

export const MEAL_PLAN_LIMITS = {
  /** 1 proposal + 1 regeneration with the validator's findings (CLAUDE.md §11: bounded). */
  maxAttempts: 2,
  /** Plans a patient can request per 24 h (each one costs an LLM call). */
  perDay: 3,
  /** A job still "generating" after this is treated as failed (process restarted). */
  staleAfterMs: 15 * 60_000,
} as const;

const DAY_MS = 24 * 60 * 60_000;
const round1 = (n: number) => Math.round(n * 10) / 10;
const emptyValues = (): PlanValues => ({
  energy_kcal: null, protein_g: null, carbohydrate_g: null, fat_g: null, sodium_mg: null, potassium_mg: null, phosphorus_mg: null, calcium_mg: null, animal_protein_g: null,
});
const textAnswer = (a: Answer | undefined) => (a && 'value' in a && typeof a.value === 'string' && a.value.trim() ? a.value.trim() : null);

@Injectable()
export class MealPlansService {
  private readonly logger = new Logger(MealPlansService.name);
  /** Running generation jobs (in process until Redis/BullMQ, CLAUDE.md §3). */
  private readonly jobs = new Map<string, Promise<void>>();

  constructor(
    @Inject(MEAL_PLAN_REPOSITORY) private readonly repo: MealPlanRepository,
    @Inject(MEAL_PLAN_PROVIDER) private readonly provider: MealPlanProvider,
    @Inject(MEAL_VALIDATION_RULESET) private readonly ruleset: MealValidationRuleset,
    @Inject(MEAL_PLAN_PROMPT) private readonly prompt: MealPlanPrompt,
    private readonly targetsService: NutrientTargetsService,
    private readonly recipes: RecipesService,
    private readonly foods: FoodsService,
    private readonly questionnaires: QuestionnairesService,
    private readonly patients: PatientsService,
  ) {}

  /** Starts a generation job; the plan is returned at once with status "generating". */
  async generate(patientId: string, requestedBy: string, now: Date) {
    await this.patients.get(patientId);
    const recent = await this.repo.listByPatient(patientId, 5);
    if (recent.some((p) => p.generation === 'generating' && !this.isStale(p, now))) {
      throw new MealPlanError('Menyu artıq hazırlanır.', 'plan_generating');
    }
    if ((await this.repo.countSince(patientId, new Date(now.getTime() - DAY_MS))) >= MEAL_PLAN_LIMITS.perDay) {
      throw new MealPlanError(`Gündə ən çox ${MEAL_PLAN_LIMITS.perDay} menyu hazırlamaq olar.`, 'plan_limit');
    }
    const targets = await this.targetsService.targets(patientId, now);
    const block = planGenerationBlock(targets);
    if (block) {
      throw new MealPlanError(
        block === 'targets_require_doctor'
          ? 'Bəzi qida hədəflərini əvvəlcə həkim təyin etməlidir.'
          : 'Menyu üçün qida hədəfləri hazır deyil (anket və ölçülər).',
        block,
      );
    }
    const snapshot: TargetsSnapshot = {
      status: targets.status,
      targets: targets.targets,
      rulesetVersion: targets.ruleset.version,
      engineVersion: targets.engineVersion,
    };
    const plan: StoredMealPlan = {
      id: randomUUID(),
      patientId,
      requestedBy,
      generation: 'generating',
      errorCode: null,
      outcome: null,
      plan: null,
      resolved: null,
      totals: null,
      findings: null,
      targets: snapshot,
      model: null,
      promptVersion: this.prompt.version,
      schemaVersion: MEAL_PLAN_SCHEMA_VERSION,
      validationRulesetVersion: this.ruleset.version,
      attempts: 0,
      inputTokens: null,
      outputTokens: null,
      createdAt: now,
      finishedAt: null,
    };
    await this.repo.insert(plan);
    const allergies = await this.allergies(patientId, now);
    const job = this.run(plan, targets.inputs.profiles, allergies)
      .catch((e: unknown) => this.logger.error(`meal plan ${plan.id} failed: ${e instanceof Error ? e.message : 'unknown'}`))
      .finally(() => this.jobs.delete(plan.id));
    this.jobs.set(plan.id, job);
    return this.summary(plan, undefined, now);
  }

  /** Tests: wait for a running job. */
  async settled(planId: string) {
    await this.jobs.get(planId);
  }

  private async run(plan: StoredMealPlan, profiles: string[], allergies: string | null) {
    const catalog = await this.catalog();
    const usable = [...catalog.values()].filter((e) => e.usable);
    const targets = plan.targets.targets;
    const context = {
      language: 'az',
      profiles,
      allergies_patient_text: allergies,
      targets: targets.map((t) => ({ nutrient: t.nutrient, status: t.status, min: t.min, max: t.max, unit: t.unit })),
      catalog: usable.map((e) => ({
        ref: e.ref,
        name: e.names.az,
        category: e.category,
        per: e.kind === 'recipe' ? '1 serving' : '100 g',
        values: Object.fromEntries(Object.entries(e.values).map(([k, v]) => [k, v === null ? null : round1(v)])),
      })),
    };
    const system = this.prompt.text.replace('{{tolerance}}', String(this.ruleset.tolerancePercent));

    let best: { plan: AiMealPlan; result: ReturnType<typeof validateMealPlan> } | null = null;
    let feedback: { plan: unknown; findings: PlanFinding[] } | null = null;
    let attempts = 0;
    let model: string | null = null;
    let inputTokens = 0;
    let outputTokens = 0;
    try {
      while (attempts < MEAL_PLAN_LIMITS.maxAttempts) {
        attempts++;
        const user = JSON.stringify(
          feedback
            ? { ...context, previous_attempt: feedback.plan, validator_findings: feedback.findings.filter((f) => f.severity === 'fail').map((f) => f.message) }
            : context,
        );
        const out = await this.provider.propose({ system, user });
        model = out.model;
        inputTokens += out.inputTokens;
        outputTokens += out.outputTokens;
        const parsed = aiMealPlanSchema.safeParse(out.raw);
        if (!parsed.success) {
          const msg = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`);
          feedback = { plan: out.raw, findings: msg.map((m) => ({ severity: 'fail', code: 'structure', message: m })) };
          continue;
        }
        const result = validateMealPlan(parsed.data, catalog, targets, this.ruleset, { allergiesText: allergies });
        if (!best || best.result.outcome === 'failed') best = { plan: parsed.data, result };
        if (result.outcome !== 'failed') break;
        feedback = { plan: parsed.data, findings: result.findings };
      }
    } catch (e) {
      await this.repo.finish(plan.id, {
        generation: 'failed',
        errorCode: e instanceof AiProviderError ? e.code : 'ai_unavailable',
        outcome: null, plan: null, resolved: null, totals: null, findings: null,
        model, attempts, inputTokens, outputTokens, finishedAt: new Date(),
      });
      if (!(e instanceof AiProviderError)) throw e;
      return;
    }

    if (!best) {
      await this.repo.finish(plan.id, {
        generation: 'failed', errorCode: 'ai_invalid_output', outcome: null, plan: null, resolved: null, totals: null,
        findings: feedback?.findings ?? null, model, attempts, inputTokens, outputTokens, finishedAt: new Date(),
      });
      return;
    }
    await this.repo.finish(plan.id, {
      generation: 'done',
      errorCode: null,
      outcome: best.result.outcome,
      plan: best.plan,
      resolved: this.resolve(best.plan, catalog),
      totals: best.result.days,
      findings: best.result.findings,
      model, attempts, inputTokens, outputTokens, finishedAt: new Date(),
    });
  }

  /** Approved recipes and verified foods, values recalculated from the database. */
  private async catalog(): Promise<Map<string, CatalogEntry>> {
    const [recipes, foods] = await Promise.all([this.recipes.list(), this.foods.listVerified()]);
    const foodByKey = new Map(foods.map((f) => [f.key, f]));
    const map = new Map<string, CatalogEntry>();
    for (const f of foods) {
      const values = emptyValues();
      for (const k of PLAN_NUTRIENTS) values[k] = f.per100g[k] ?? null;
      const protein = f.per100g.protein_g;
      values.animal_protein_g = isAnimalCategory(this.ruleset, f.category) ? (protein ?? null) : 0;
      map.set(`food:${f.key}`, { ref: `food:${f.key}`, kind: 'food', usable: true, names: f.names, category: f.category, values });
    }
    for (const r of recipes) {
      const values = emptyValues();
      for (const k of PLAN_NUTRIENTS) values[k] = r.nutrition.perServing[k];
      let animal: number | null = 0;
      for (const i of r.ingredients) {
        const f = i.foodKey ? foodByKey.get(i.foodKey) : undefined;
        if (!f) {
          animal = null; // ingredient not verified → unknown, and the recipe is unusable
          break;
        }
        if (!isAnimalCategory(this.ruleset, f.category)) continue;
        const p = f.per100g.protein_g;
        if (p === undefined || animal === null) {
          animal = null;
          break;
        }
        animal += (p * i.grams) / 100;
      }
      values.animal_protein_g = animal === null ? null : round1(animal / r.servings);
      const usable = r.status === 'approved' && r.ingredients.every((i) => i.verificationStatus === 'verified');
      map.set(`recipe:${r.key}`, { ref: `recipe:${r.key}`, kind: 'recipe', usable, names: r.names, category: r.category, values });
    }
    return map;
  }

  private resolve(plan: AiMealPlan, catalog: Map<string, CatalogEntry>): ResolvedDay[] {
    return [...plan.days]
      .sort((a, b) => a.day - b.day)
      .map((d) => ({
        day: d.day,
        meals: d.meals.map((m) => ({
          mealType: m.meal_type,
          note: m.preparation_note,
          items: m.items.map((i) => {
            const e = catalog.get(i.ref);
            const f = i.unit === 'serving' ? i.amount : i.amount / 100;
            const values = emptyValues();
            if (e) for (const k of Object.keys(values) as Array<keyof PlanValues>) {
              const v = e.values[k];
              values[k] = v === null ? null : round1(v * f);
            }
            return { ref: i.ref, names: e?.names ?? { az: i.ref, ru: i.ref, en: i.ref }, amount: i.amount, unit: i.unit, values };
          }),
        })),
      }));
  }

  private async allergies(patientId: string, now: Date) {
    const state = await this.questionnaires.state(patientId, 'intake', now).catch((e: unknown) => {
      if (e instanceof NotFoundError) return null;
      throw e;
    });
    return textAnswer(state?.answers['core.allergies']);
  }

  private isStale(p: StoredMealPlan, now: Date) {
    return p.generation === 'generating' && now.getTime() - p.createdAt.getTime() > MEAL_PLAN_LIMITS.staleAfterMs;
  }

  private status(p: StoredMealPlan, review: MealPlanReview | undefined, now: Date) {
    if (p.generation === 'generating') return this.isStale(p, now) ? 'generation_failed' : 'generating';
    if (p.generation === 'failed') return 'generation_failed';
    return review?.decision ?? 'awaiting_review';
  }

  private summary(p: StoredMealPlan, review: MealPlanReview | undefined, now: Date) {
    return {
      id: p.id,
      status: this.status(p, review, now),
      outcome: p.outcome,
      errorCode: p.generation === 'generating' && this.isStale(p, now) ? 'ai_timeout' : p.errorCode,
      createdAt: p.createdAt,
      finishedAt: p.finishedAt,
      review: review ? { decision: review.decision, note: review.note, reviewedAt: review.createdAt } : null,
    };
  }

  /** Patient: items, totals and targets only. */
  private patientDetail(p: StoredMealPlan, review: MealPlanReview | undefined, now: Date) {
    return { ...this.summary(p, review, now), days: p.resolved, totals: p.totals, targets: p.targets.targets };
  }

  /** Doctor: also findings, versions and attempts. */
  private doctorDetail(p: StoredMealPlan, review: MealPlanReview | undefined, now: Date) {
    return {
      ...this.patientDetail(p, review, now),
      findings: p.findings,
      versions: {
        model: p.model,
        prompt: p.promptVersion,
        schema: p.schemaVersion,
        validationRuleset: p.validationRulesetVersion,
        targetsRuleset: p.targets.rulesetVersion,
        targetsEngine: p.targets.engineVersion,
      },
      attempts: p.attempts,
    };
  }

  async list(patientId: string, now: Date) {
    const plans = await this.repo.listByPatient(patientId, 20);
    const reviews = await this.repo.latestReviews(plans.map((p) => p.id));
    return plans.map((p) => this.summary(p, reviews.get(p.id), now));
  }

  private async load(patientId: string, planId: string) {
    const p = await this.repo.findById(planId);
    if (!p || p.patientId !== patientId) throw new NotFoundError('Menyu tapılmadı');
    return { p, review: (await this.repo.latestReviews([p.id])).get(p.id) };
  }

  async getForDoctor(patientId: string, planId: string, now: Date) {
    const { p, review } = await this.load(patientId, planId);
    return this.doctorDetail(p, review, now);
  }

  /** The patient sees only plans the doctor approved. */
  async getForPatient(patientId: string, planId: string, now: Date) {
    const { p, review } = await this.load(patientId, planId);
    if (review?.decision !== 'approved') throw new NotFoundError('Menyu tapılmadı');
    return this.patientDetail(p, review, now);
  }

  /** The newest plan the doctor approved, or null. */
  async current(patientId: string, now: Date) {
    const plans = await this.repo.listByPatient(patientId, 20);
    const reviews = await this.repo.latestReviews(plans.map((p) => p.id));
    const p = plans.find((x) => reviews.get(x.id)?.decision === 'approved');
    return p ? this.patientDetail(p, reviews.get(p.id), now) : null;
  }

  /** Doctor's decision (CLAUDE.md §13): recorded who/when; a failed plan cannot be approved. */
  async review(patientId: string, planId: string, input: { decision: 'approved' | 'rejected'; note?: string }, doctorUserId: string, now: Date) {
    const p = await this.repo.findById(planId);
    if (!p || p.patientId !== patientId) throw new NotFoundError('Menyu tapılmadı');
    if (p.generation !== 'done') throw new MealPlanError('Menyu hələ hazır deyil.', 'plan_not_ready');
    if (input.decision === 'approved' && p.outcome !== 'passed' && p.outcome !== 'requires_review') {
      throw new MealPlanError('Yoxlamadan keçməyən menyu təsdiqlənə bilməz.', 'plan_not_approvable');
    }
    await this.repo.insertReview({ id: randomUUID(), planId, decision: input.decision, note: input.note?.trim() || null, reviewedBy: doctorUserId, createdAt: now });
    return this.getForDoctor(patientId, planId, now);
  }
}
