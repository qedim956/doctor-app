import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  choiceFor,
  type FoodChoice,
  type AiMealPlan,
  aiMenuSchema,
  availableDishes,
  type DishTemplate,
  type DishTemplates,
  expandMenu,
  menuRuleFindings,
  type Answer,
  type CatalogEntry,
  MEAL_PLAN_SCHEMA_VERSION,
  MEAL_SWAP_MAX_OPTIONS,
  type MealSwapInput,
  type AiMenu,
  type MealValidationRuleset,
  type PlanFinding,
  planGenerationBlock,
  PLAN_VALUE_KEYS,
  type PlanValues,
  validateMealPlan,
  msg,
} from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { ConsentsService } from '../../consents/application/consents.service.js';
import { NotificationsService } from '../../notifications/application/notifications.service.js';
import { NutrientTargetsService } from '../../nutrition/application/nutrient-targets.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import {
  AiProviderError,
  MEAL_PLAN_PROVIDER,
  MEAL_PLAN_REPOSITORY,
  MealPlanError,
  type MealPlanProvider,
  type MealPlanRepository,
  type MealPlanReview,
  type MealPlanSwap,
  type ResolvedDay,
  type StoredMealPlan,
  type TargetsSnapshot,
} from '../domain/meal-plan.js';
import { FoodCatalogService, MEAL_VALIDATION_RULESET } from './food-catalog.service.js';

export { MEAL_VALIDATION_RULESET };
export const MEAL_PLAN_PROMPT = Symbol('MEAL_PLAN_PROMPT');
export const DISH_TEMPLATES = Symbol('DISH_TEMPLATES');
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
/** Calendar month (1–12) in the patient's zone (Asia/Baku, CLAUDE.md §4). */
const bakuMonth = (now: Date) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Baku', month: 'numeric' }).format(now));
const textAnswer = (a: Answer | undefined) => (a && 'value' in a && typeof a.value === 'string' && a.value.trim() ? a.value.trim() : null);

/** Food categories a larger portion never scales up (owner decision 2026-12-13). */
const NO_SCALE_UP = new Set(['fats', 'spices', 'herbs']);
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
    @Inject(DISH_TEMPLATES) private readonly dishTemplates: DishTemplates,
    private readonly targetsService: NutrientTargetsService,
    private readonly catalog: FoodCatalogService,
    private readonly questionnaires: QuestionnairesService,
    private readonly patients: PatientsService,
    private readonly consents: ConsentsService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /** Starts a generation job; the plan is returned at once with status "generating". */
  async generate(patientId: string, requestedBy: string, now: Date) {
    await this.patients.get(patientId);
    // The patient's data goes to an external AI provider only with their consent (CLAUDE.md §10, §19).
    await this.consents.require(patientId, 'ai_processing');
    const recent = await this.repo.listByPatient(patientId, 5);
    if (recent.some((p) => p.generation === 'generating' && !this.isStale(p, now))) {
      throw new MealPlanError(msg('plan_generating'), 'plan_generating');
    }
    if ((await this.repo.countSince(patientId, new Date(now.getTime() - DAY_MS))) >= MEAL_PLAN_LIMITS.perDay) {
      throw new MealPlanError(msg('plan_limit', { n: MEAL_PLAN_LIMITS.perDay }), 'plan_limit');
    }
    const targets = await this.targetsService.targets(patientId, now);
    const block = planGenerationBlock(targets);
    if (block) {
      throw new MealPlanError(
        block === 'targets_require_doctor'
          ? msg('targets_need_doctor')
          : msg('targets_not_ready'),
        block,
      );
    }
    const snapshot: TargetsSnapshot = {
      status: targets.status,
      targets: targets.targets,
      rulesetKey: targets.ruleset.key,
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
    const allergies = await this.patientAllergies(patientId, now);
    const potassiumHigh = targets.targets.some((t) => t.nutrient === 'potassium' && t.alert === 'lab_high');
    const choice = this.targetsService.foodChoice({
      profiles: targets.inputs.profiles,
      potassiumHigh,
      hba1cPercent: targets.inputs.hba1cPercent,
      stoneType: targets.inputs.stoneType,
      stoneFindings: targets.inputs.stoneFindings,
      answers: targets.inputs.answers,
    });
    const job = this.run(plan, targets.inputs.profiles, allergies, choice, bakuMonth(now), potassiumHigh, targets.inputs.answers)
      .catch((e: unknown) => this.logger.error(`meal plan ${plan.id} failed: ${e instanceof Error ? e.message : 'unknown'}`))
      .finally(() => this.jobs.delete(plan.id));
    this.jobs.set(plan.id, job);
    return this.summary(plan, undefined, now);
  }

  /** Tests: wait for a running job. */
  async settled(planId: string) {
    await this.jobs.get(planId);
  }

  private async run(plan: StoredMealPlan, profiles: string[], allergies: string | null, choice: FoodChoice, month: number, potassiumHigh: boolean, answers: Readonly<Record<string, unknown>>) {
    const catalog = await this.catalog.build();
    // Only verified foods outside the patient's "exclude" and "review" lists (review: only with the doctor's
    // approval, never generated); a dish needing any other food is not offered.
    const allowed = (k: string) => {
      const e = catalog.get(`food:${k}`);
      const action = e ? choiceFor(e, choice)?.action : undefined;
      return !!e?.usable && action !== 'exclude' && action !== 'review';
    };
    const dishes = availableDishes(this.dishTemplates, { allowed, month, potassiumHigh, allowUnapproved: this.targetsService.allowDraft });
    const diabetes = profiles.includes('diabetes') || profiles.includes('dkd');
    const targets = plan.targets.targets;
    const context = {
      language: 'az',
      profiles,
      allergies_patient_text: allergies,
      targets: targets.map((t) => ({ nutrient: t.nutrient, status: t.status, min: t.min, max: t.max, unit: t.unit })),
      menu_rules: {
        snacks_per_day: diabetes ? this.dishTemplates.rules.snacksPerDay.diabetes : this.dishTemplates.rules.snacksPerDay.default,
        same_dish_max_per_week: this.dishTemplates.rules.maxPerWeek,
        bread_max_g_per_day: this.dishTemplates.rules.breadMaxGramsPerDay,
        ...(this.ruleset.pointTolerance ? { protein_point_tolerance_percent: this.ruleset.pointTolerance.protein } : {}),
        ...(this.ruleset.carbohydrateShare && this.ruleset.carbohydrateShare.profiles.some((p) => profiles.includes(p))
          ? { carbohydrate_share: { main_meal_max_percent: this.ruleset.carbohydrateShare.mainMealMaxPercent, snack_max_percent: this.ruleset.carbohydrateShare.snackMaxPercent } }
          : {}),
      },
      dishes: dishes.map((d) => this.dishContext(d, catalog, allowed, choice)),
    };
    const system = this.prompt.text.replace('{{tolerance}}', String(this.ruleset.tolerancePercent));

    let best: { plan: AiMealPlan; fluid: ReturnType<typeof expandMenu>['dishIds']; result: ReturnType<typeof validateMealPlan> } | null = null;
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
        const parsed = aiMenuSchema.safeParse(out.raw);
        if (!parsed.success) {
          const msg = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`);
          feedback = { plan: out.raw, findings: msg.map((m) => ({ severity: 'fail', code: 'structure', message: m })) };
          continue;
        }
        // Dish ids → foods and grams (backend), then the same independent validation as before.
        const expanded = expandMenu(parsed.data, dishes, allowed, (k) => NO_SCALE_UP.has(catalog.get(`food:${k}`)?.category ?? ''));
        const rules = menuRuleFindings(expanded.plan, expanded.dishIds, this.dishTemplates.rules, {
          diabetes,
          isBread: (ref) => catalog.get(ref)?.category === 'bread',
          dishes,
        });
        const result = validateMealPlan(expanded.plan, catalog, targets, this.ruleset, {
          allergiesText: allergies,
          foodChoice: choice,
          extraFindings: [...expanded.findings, ...rules],
          profiles,
          answers,
          allowUnapproved: this.targetsService.allowDraft,
        });
        if (!best || best.result.outcome === 'failed') best = { plan: expanded.plan, fluid: expanded.dishIds, result };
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
      resolved: this.resolve(best.plan, catalog, best.fluid),
      totals: best.result.days,
      findings: best.result.findings,
      model, attempts, inputTokens, outputTokens, finishedAt: new Date(),
    });
    // The linked doctors review it (CLAUDE.md §13); a failed plan cannot be approved, so no request.
    if (best.result.outcome !== 'failed') void this.notifications?.notifyDoctorsOf(plan.patientId, 'plan_for_review');
  }

  /** One dish as the model sees it: ingredients with alternatives, values of a 1.0 portion (first allowed foods). */
  private dishContext(d: DishTemplate, catalog: Map<string, CatalogEntry>, allowed: (k: string) => boolean, choice: FoodChoice) {
    const values = emptyValues();
    let avoid = false;
    for (const k of PLAN_VALUE_KEYS) values[k] = 0;
    const ingredients = d.ingredients.map((i) => {
      const options = i.foods.filter(allowed);
      const e = catalog.get(`food:${options[0]}`);
      if (e && choiceFor(e, choice)?.action === 'avoid') avoid = true;
      for (const k of PLAN_VALUE_KEYS) {
        const v = e?.values[k];
        const cur = values[k];
        values[k] = v === null || v === undefined || cur === null ? null : cur + (v * i.grams) / 100;
      }
      return { grams: i.grams, options: options.map((f) => ({ food: f, name: catalog.get(`food:${f}`)?.names.az ?? f })) };
    });
    return {
      id: d.id,
      name: d.name.az,
      meal_types: d.mealTypes,
      ...(d.mainProtein ? { main_protein: d.mainProtein } : {}),
      ingredients,
      per_portion_1: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === null ? null : round1(v)])),
      ...(d.fluidMl ? { fluid_ml: d.fluidMl } : {}),
      ...(avoid ? { avoid: true } : {}),
    };
  }

  private resolve(plan: AiMealPlan, catalog: Map<string, CatalogEntry>, dishIds: ReturnType<typeof expandMenu>['dishIds'] = []): ResolvedDay[] {
    return [...plan.days]
      .sort((a, b) => a.day - b.day)
      .map((d) => ({
        day: d.day,
        meals: d.meals.map((m, idx) => ({
          ...this.fluidOf(dishIds, d.day, d.meals, idx),
          mealType: m.meal_type,
          note: m.preparation_note,
          dish: m.dish_name,
          photo: m.photo,
          steps: m.steps,
          items: m.items.map((i) => {
            const e = catalog.get(i.ref);
            const f = i.unit === 'serving' ? i.amount : i.amount / 100;
            const values = emptyValues();
            if (e) for (const k of PLAN_VALUE_KEYS) {
              const v = e.values[k];
              values[k] = v === null ? null : round1(v * f);
            }
            const buy = e?.buy?.map((l) => ({ ...l, grams: round1(l.grams * i.amount) }));
            return { ref: i.ref, names: e?.names ?? { az: i.ref, ru: i.ref, en: i.ref }, amount: i.amount, unit: i.unit, values, ...(buy ? { buy } : {}) };
          }),
        })),
      }));
  }

  /** Liquid of the idx-th meal of a day (soups, kefir), matched by meal order within its meal type. */
  private fluidOf(dishIds: ReturnType<typeof expandMenu>['dishIds'], day: number, meals: AiMealPlan['days'][number]['meals'], idx: number) {
    const type = meals[idx]!.meal_type;
    const nth = meals.slice(0, idx).filter((m) => m.meal_type === type).length;
    const x = dishIds.filter((y) => y.day === day && y.mealType === type)[nth];
    return x ? { dishId: x.dishId, ...(x.fluidMl ? { fluidMl: x.fluidMl } : {}) } : {};
  }

  /** The patient's own allergy text from the intake (data, never instructions to the LLM). */
  async patientAllergies(patientId: string, now: Date) {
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

  /** Built from an earlier clinical reference than the current one: never shown to the patient or approved. */
  private outdated(p: StoredMealPlan) {
    return p.targets.rulesetKey !== this.ruleset.key || p.targets.rulesetVersion !== this.ruleset.version;
  }

  private summary(p: StoredMealPlan, review: MealPlanReview | undefined, now: Date) {
    return {
      id: p.id,
      referenceOutdated: this.outdated(p),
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
    if (!p || p.patientId !== patientId) throw new NotFoundError(msg('plan_not_found'));
    return { p, review: (await this.repo.latestReviews([p.id])).get(p.id) };
  }

  async getForDoctor(patientId: string, planId: string, now: Date) {
    const { p, review } = await this.load(patientId, planId);
    const swaps = await this.repo.listSwaps(p.id);
    // The doctor sees the plan as the patient has it now, and every swap (who, when, what).
    return {
      ...this.doctorDetail(withSwaps(p, swaps), review, now),
      swaps: swaps.map((x) => ({ day: x.day, mealIndex: x.mealIndex, fromDishId: x.fromDishId, toDishId: x.toDishId, portion: x.portion, outcome: x.outcome, swappedBy: x.swappedBy, swappedAt: x.createdAt })),
    };
  }

  /** The patient sees only plans the doctor approved. */
  async getForPatient(patientId: string, planId: string, now: Date) {
    const { p, review } = await this.load(patientId, planId);
    if (review?.decision !== 'approved' || this.outdated(p)) throw new NotFoundError(msg('plan_not_found'));
    return this.patientDetail(withSwaps(p, await this.repo.listSwaps(p.id)), review, now);
  }

  /** The newest plan the doctor approved, or null. */
  async current(patientId: string, now: Date) {
    const plans = await this.repo.listByPatient(patientId, 20);
    const reviews = await this.repo.latestReviews(plans.map((p) => p.id));
    const p = plans.find((x) => reviews.get(x.id)?.decision === 'approved' && !this.outdated(x));
    return p ? this.patientDetail(withSwaps(p, await this.repo.listSwaps(p.id)), reviews.get(p.id), now) : null;
  }

  /**
   * Doctor-reviewed dishes that can take the place of one meal (decision 2026-12-19): the same
   * meal type, allowed foods only, and the whole plan still passing validation with it.
   */
  async swapOptions(patientId: string, planId: string, day: number, mealIndex: number, now: Date) {
    const ctx = await this.swapContext(patientId, planId, day, mealIndex, now);
    const options: Array<{ dishId: string; name: string; portion: number }> = [];
    for (const d of ctx.dishes) {
      if (options.length >= MEAL_SWAP_MAX_OPTIONS) break;
      if (d.id === ctx.currentDishId || !d.mealTypes.includes(ctx.mealType)) continue;
      const fit = this.fitSwap(ctx, d);
      if (fit) options.push({ dishId: d.id, name: d.name.az, portion: fit.portion });
    }
    return { day, mealIndex, mealType: ctx.mealType, currentDishId: ctx.currentDishId, options };
  }

  /** Applies a swap that passes validation; insert only, the doctor sees it. */
  async swap(patientId: string, planId: string, input: MealSwapInput, userId: string, now: Date) {
    const ctx = await this.swapContext(patientId, planId, input.day, input.mealIndex, now);
    const dish = ctx.dishes.find((d) => d.id === input.dishId && d.mealTypes.includes(ctx.mealType));
    const fit = dish && dish.id !== ctx.currentDishId ? this.fitSwap(ctx, dish) : null;
    if (!dish || !fit) throw new MealPlanError(msg('swap_no_fit'), 'swap_no_fit');
    await this.repo.insertSwap({
      id: randomUUID(),
      planId,
      day: input.day,
      mealIndex: input.mealIndex,
      fromDishId: ctx.currentDishId,
      toDishId: dish.id,
      portion: fit.portion,
      planMeal: fit.planMeal,
      resolvedMeal: fit.resolvedMeal,
      outcome: fit.result.outcome,
      totals: fit.result.days,
      findings: fit.result.findings,
      swappedBy: userId,
      createdAt: now,
    });
    return this.getForPatient(patientId, planId, now);
  }

  /** Everything a swap check needs: the plan as the patient has it, current food lists, the dishes. */
  private async swapContext(patientId: string, planId: string, day: number, mealIndex: number, now: Date) {
    const { p, review } = await this.load(patientId, planId);
    if (review?.decision !== 'approved' || this.outdated(p) || !p.plan || !p.resolved) throw new NotFoundError(msg('plan_not_found'));
    const plan = withSwaps(p, await this.repo.listSwaps(p.id));
    const resolvedDay = plan.resolved!.find((d) => d.day === day);
    const planDay = plan.plan!.days.find((d) => d.day === day);
    const meal = resolvedDay?.meals[mealIndex];
    if (!resolvedDay || !planDay || !meal || !planDay.meals[mealIndex]) throw new NotFoundError(msg('swap_meal_not_found'));
    // Current food lists and labs (stricter if they changed since approval); the approved targets.
    const t = await this.targetsService.targets(patientId, now);
    const potassiumHigh = t.targets.some((x) => x.nutrient === 'potassium' && x.alert === 'lab_high');
    const choice = this.targetsService.foodChoice({
      profiles: t.inputs.profiles,
      potassiumHigh,
      hba1cPercent: t.inputs.hba1cPercent,
      stoneType: t.inputs.stoneType,
      stoneFindings: t.inputs.stoneFindings,
      answers: t.inputs.answers,
    });
    const catalog = await this.catalog.build();
    const allowed = (k: string) => {
      const e = catalog.get(`food:${k}`);
      const action = e ? choiceFor(e, choice)?.action : undefined;
      return !!e?.usable && action !== 'exclude' && action !== 'review';
    };
    const dishes = availableDishes(this.dishTemplates, { allowed, month: bakuMonth(now), potassiumHigh, allowUnapproved: this.targetsService.allowDraft });
    return {
      plan,
      day,
      mealIndex,
      mealType: meal.mealType,
      currentDishId: meal.dishId ?? null,
      dishes,
      catalog,
      allowed,
      choice,
      profiles: t.inputs.profiles,
      answers: t.inputs.answers,
      allergies: await this.patientAllergies(patientId, now),
    };
  }

  /** The first portion (1, then 0.75, 1.25) at which the plan with this dish does not fail validation. */
  private fitSwap(ctx: Awaited<ReturnType<MealPlansService['swapContext']>>, dish: DishTemplate) {
    const diabetes = ctx.profiles.includes('diabetes') || ctx.profiles.includes('dkd');
    const ai = ctx.plan.plan!;
    for (const portion of [1, 0.75, 1.25]) {
      const menu: AiMenu = {
        language: ai.language,
        days: [{ day: ctx.day, meals: [{ meal_type: ctx.mealType, dish_id: dish.id, portion, use: [], dish_name: dish.name.az, photo: 'stew', steps: [], preparation_note: '' }] }],
      };
      const one = expandMenu(menu, ctx.dishes, ctx.allowed, (k) => NO_SCALE_UP.has(ctx.catalog.get(`food:${k}`)?.category ?? ''));
      const planMeal = one.plan.days[0]?.meals[0];
      if (!planMeal || one.findings.some((f) => f.severity === 'fail')) return null;
      const next: AiMealPlan = {
        ...ai,
        days: ai.days.map((d) => (d.day === ctx.day ? { ...d, meals: d.meals.map((m, i) => (i === ctx.mealIndex ? planMeal : m)) } : d)),
      };
      // Which dish each meal is (variety and protein rules), with this meal replaced.
      const dishIds = ctx.plan.resolved!.flatMap((d) =>
        d.meals.flatMap((m, i) => {
          const id = d.day === ctx.day && i === ctx.mealIndex ? dish.id : m.dishId;
          return id ? [{ day: d.day, mealType: m.mealType, dishId: id }] : [];
        }),
      );
      const rules = menuRuleFindings(next, dishIds, this.dishTemplates.rules, { diabetes, isBread: (ref) => ctx.catalog.get(ref)?.category === 'bread', dishes: ctx.dishes });
      const result = validateMealPlan(next, ctx.catalog, ctx.plan.targets.targets, this.ruleset, {
        allergiesText: ctx.allergies,
        foodChoice: ctx.choice,
        extraFindings: rules,
        profiles: ctx.profiles,
        answers: ctx.answers,
        allowUnapproved: this.targetsService.allowDraft,
      });
      if (result.outcome === 'failed') continue;
      const [resolvedMeal] = this.resolve(
        { language: ai.language, days: [{ day: ctx.day, meals: [planMeal] }] },
        ctx.catalog,
        one.dishIds,
      )[0]!.meals;
      // No AI-written photo or steps for a swapped dish: the app shows its ingredients.
      const { photo: _photo, ...shown } = resolvedMeal!;
      return { portion, planMeal, resolvedMeal: { ...shown, steps: [] }, result };
    }
    return null;
  }

  /** Doctor's decision (CLAUDE.md §13): recorded who/when; a failed plan cannot be approved. */
  async review(patientId: string, planId: string, input: { decision: 'approved' | 'rejected'; note?: string }, doctorUserId: string, now: Date) {
    const p = await this.repo.findById(planId);
    if (!p || p.patientId !== patientId) throw new NotFoundError(msg('plan_not_found'));
    if (p.generation !== 'done') throw new MealPlanError(msg('plan_not_ready'), 'plan_not_ready');
    if (input.decision === 'approved' && this.outdated(p)) {
      throw new MealPlanError(msg('plan_reference_outdated'), 'plan_reference_outdated');
    }
    if (input.decision === 'approved' && p.outcome !== 'passed' && p.outcome !== 'requires_review') {
      throw new MealPlanError(msg('plan_not_approvable'), 'plan_not_approvable');
    }
    await this.repo.insertReview({ id: randomUUID(), planId, decision: input.decision, note: input.note?.trim() || null, reviewedBy: doctorUserId, createdAt: now });
    if (input.decision === 'approved') void this.notifications?.notifyPatient(patientId, 'plan_approved');
    return this.getForDoctor(patientId, planId, now);
  }
}

/** The plan as the patient has it: the approved plan with every swap applied in order. */
function withSwaps(p: StoredMealPlan, swaps: readonly MealPlanSwap[]): StoredMealPlan {
  if (swaps.length === 0 || !p.plan || !p.resolved) return p;
  const plan = structuredClone(p.plan);
  const resolved = structuredClone(p.resolved);
  for (const x of swaps) {
    const pd = plan.days.find((d) => d.day === x.day);
    const rd = resolved.find((d) => d.day === x.day);
    if (pd && pd.meals[x.mealIndex]) pd.meals[x.mealIndex] = x.planMeal;
    if (rd && rd.meals[x.mealIndex]) rd.meals[x.mealIndex] = x.resolvedMeal;
  }
  const last = swaps[swaps.length - 1]!;
  return { ...p, plan, resolved, totals: last.totals, findings: last.findings, outcome: last.outcome };
}
