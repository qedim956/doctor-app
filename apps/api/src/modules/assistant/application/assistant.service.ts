import { Inject, Injectable, Logger } from '@nestjs/common';
import { ASSISTANT_LIMITS, type Locale, msg, PAGE_LIMIT_DEFAULT, type PageQuery, toPage } from '@clinic/domain';
import { ConsentsService } from '../../consents/application/consents.service.js';
import { FoodsService } from '../../foods/application/foods.service.js';
import { MealPlansService } from '../../meal-plans/application/meal-plans.service.js';
import { NutrientTargetsService } from '../../nutrition/application/nutrient-targets.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import {
  ASSISTANT_PROMPT,
  ASSISTANT_PROVIDER,
  ASSISTANT_REPOSITORY,
  AssistantError,
  type AssistantMessage,
  type AssistantPrompt,
  type AssistantProvider,
  type AssistantRepository,
  type AssistantTurn,
  newAssistantMessage,
} from '../domain/assistant.js';

const DAY_MS = 86_400_000;
/** Target statuses that carry a number the patient may be told (CLAUDE.md §7: unknown is never a number). */
const WITH_NUMBER = new Set(['ready', 'prescribed']);

/**
 * AI nutrition assistant (CLAUDE.md §10, §12). The LLM only explains the approved data it is
 * given; targets, food lists and the menu come from the rules engine and the doctor.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    @Inject(ASSISTANT_REPOSITORY) private readonly repo: AssistantRepository,
    @Inject(ASSISTANT_PROVIDER) private readonly provider: AssistantProvider,
    @Inject(ASSISTANT_PROMPT) private readonly prompt: AssistantPrompt,
    private readonly targets: NutrientTargetsService,
    private readonly mealPlans: MealPlansService,
    private readonly foods: FoodsService,
    private readonly patients: PatientsService,
    private readonly consents: ConsentsService,
  ) {}

  /** Whether the assistant may answer: the prompt needs the clinical owner's approval (dev flag aside). */
  status() {
    const available = this.prompt.approval === 'approved' || this.targets.allowDraft;
    return { available, promptVersion: this.prompt.version, approval: this.prompt.approval };
  }

  async ask(patientId: string, authorUserId: string, question: string, language: Locale, now: Date) {
    await this.patients.get(patientId);
    if (!this.status().available) throw new AssistantError(msg('assistant_not_approved'), 'assistant_not_approved');
    await this.consents.require(patientId, 'ai_processing');
    if ((await this.repo.countPatientMessagesSince(patientId, new Date(now.getTime() - DAY_MS))) >= ASSISTANT_LIMITS.perDay) {
      throw new AssistantError(msg('assistant_limit', { n: ASSISTANT_LIMITS.perDay }), 'assistant_limit');
    }
    const history = await this.history(patientId);
    const context = await this.context(patientId, language, now);
    const answer = await this.provider.answer({ system: this.prompt.text, history, context: JSON.stringify(context), question: question.trim() });
    // Versions and sizes only, never the question, the answer or health data (CLAUDE.md §10).
    this.logger.log(`assistant answered: prompt ${this.prompt.version}, model ${answer.model}, tokens ${answer.inputTokens}/${answer.outputTokens}`);

    const asked = newAssistantMessage({ patientId, role: 'patient', text: question, authorUserId }, now);
    // One millisecond later keeps the order stable within an exchange.
    const answered = newAssistantMessage(
      {
        patientId,
        role: 'assistant',
        text: answer.text,
        model: answer.model,
        promptVersion: this.prompt.version,
        inputTokens: answer.inputTokens,
        outputTokens: answer.outputTokens,
      },
      new Date(now.getTime() + 1),
    );
    await this.repo.insertMany([asked, answered]);
    return { question: view(asked), answer: view(answered) };
  }

  /** Newest first, one page. */
  async list(patientId: string, page: PageQuery = { limit: PAGE_LIMIT_DEFAULT }) {
    await this.patients.get(patientId);
    const p = toPage(await this.repo.listByPatient(patientId, page), page.limit, (m) => ({ at: m.createdAt.toISOString(), id: m.id }));
    return { items: p.items.map(view), nextCursor: p.nextCursor, ...this.status() };
  }

  /** Earlier messages, oldest first, starting with a patient message (the API needs a user turn first). */
  private async history(patientId: string): Promise<AssistantTurn[]> {
    const recent = (await this.repo.listByPatient(patientId, { limit: ASSISTANT_LIMITS.historyMessages })).slice(0, ASSISTANT_LIMITS.historyMessages).reverse();
    const first = recent.findIndex((m) => m.role === 'patient');
    return first < 0 ? [] : recent.slice(first).map((m) => ({ role: m.role === 'patient' ? 'user' : 'assistant', text: m.text }));
  }

  /**
   * Minimal, pseudonymous context (CLAUDE.md §10 AI input): no name, contact or identifiers;
   * only approved targets, food lists, allergies and the doctor-approved menu.
   */
  async context(patientId: string, language: Locale, now: Date) {
    const t = await this.targets.targets(patientId, now);
    const potassiumHigh = t.targets.some((x) => x.nutrient === 'potassium' && x.alert === 'lab_high');
    const choice = this.targets.foodChoice({
      profiles: t.inputs.profiles,
      potassiumHigh,
      hba1cPercent: t.inputs.hba1cPercent,
      stoneType: t.inputs.stoneType,
      stoneFindings: t.inputs.stoneFindings,
      answers: t.inputs.answers,
    });
    const keys = [...choice.exclude.keys(), ...choice.review.keys(), ...choice.avoid.keys()];
    const names = new Map((await this.foods.findByKeys(keys)).map((f) => [f.key, f.names[language]]));
    const named = (m: ReadonlyMap<string, string[]>) => [...m.keys()].flatMap((k) => (names.has(k) ? [names.get(k)!] : []));
    const menu = await this.mealPlans.current(patientId, now);
    return {
      language,
      pathways: t.inputs.profiles,
      ckd_stage: t.inputs.ckdStage,
      transplant_phase: t.inputs.transplantPhase,
      targets_status: t.status,
      targets: t.targets.map((x) => ({
        nutrient: x.nutrient,
        status: x.status,
        ...(WITH_NUMBER.has(x.status) ? { min: x.min, max: x.max, unit: x.unit } : {}),
        ...(x.alert === 'lab_high' ? { note: 'latest lab above the laboratory range: talk to your doctor' } : {}),
      })),
      foods: {
        excluded: named(choice.exclude),
        doctor_review: named(choice.review),
        avoid: named(choice.avoid),
      },
      allergies_patient_text: await this.mealPlans.patientAllergies(patientId, now),
      current_menu: menu?.days
        ? {
            approved_by_doctor: true,
            days: menu.days.map((d) => ({
              day: d.day,
              meals: d.meals.map((m) => ({ meal_type: m.mealType, dish: m.dish ?? m.items.map((i) => i.names[language]).join(', ') })),
            })),
          }
        : null,
    };
  }
}

const view = (m: AssistantMessage) => ({ id: m.id, role: m.role, text: m.text, createdAt: m.createdAt });
