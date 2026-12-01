import { Inject, Injectable } from '@nestjs/common';
import {
  type Answer,
  type Answers,
  calcAge,
  type KnownValues,
  progress,
  type QuestionnaireSchema,
  type SaveAnswersInput,
  validateAnswers,
  visiblePages,
} from '@clinic/domain';
import { ConflictError, DomainError, NotFoundError } from '../../../common/errors.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { AnswerRecord } from '../domain/answer-record.js';
import {
  QUESTIONNAIRE_ANSWER_REPOSITORY,
  QUESTIONNAIRE_VERSION_REPOSITORY,
  type QuestionnaireAnswerRepository,
  type QuestionnaireVersionRepository,
} from '../domain/questionnaire.repositories.js';
import { QuestionnaireVersion } from '../domain/questionnaire-version.js';

export const QUESTIONNAIRE_CONFIG = Symbol('QUESTIONNAIRE_CONFIG');

export type QuestionnaireConfig = {
  /**
   * Serve draft (clinically unapproved) versions. Development only: draft content never
   * runs for real patients (CLAUDE.md §7). Env: QUESTIONNAIRE_ALLOW_DRAFT=true.
   */
  allowDraft: boolean;
};

export function readQuestionnaireConfig(env: NodeJS.ProcessEnv): QuestionnaireConfig {
  return { allowDraft: env.QUESTIONNAIRE_ALLOW_DRAFT === 'true' };
}

export class QuestionnaireVersionChangedError extends ConflictError {
  override readonly code = 'QUESTIONNAIRE_VERSION_CHANGED';
  constructor() {
    super('Anket yenilənib. Səhifəni yeniləyin və davam edin');
  }
}

export class InvalidAnswersError extends DomainError {
  override readonly code = 'INVALID_ANSWERS';
  override readonly errors: Array<{ field: string; message: string }>;
  constructor(problems: Array<{ field: string; message: string }>) {
    super('Bəzi cavablar düzgün deyil');
    this.errors = problems;
  }
}

@Injectable()
export class QuestionnairesService {
  constructor(
    @Inject(QUESTIONNAIRE_VERSION_REPOSITORY) private readonly versions: QuestionnaireVersionRepository,
    @Inject(QUESTIONNAIRE_ANSWER_REPOSITORY) private readonly answers: QuestionnaireAnswerRepository,
    @Inject(QUESTIONNAIRE_CONFIG) private readonly config: QuestionnaireConfig,
    private readonly patients: PatientsService,
    private readonly labs: LabsService,
  ) {}

  /** CLI: store a new immutable version from JSON. Returns release warnings. */
  async publish(raw: unknown, now: Date) {
    const { version, warnings } = QuestionnaireVersion.create(raw, now);
    await this.versions.insert(version);
    return { version: version.toJSON(), warnings };
  }

  /** The patient's current state of questionnaire `key`. */
  async state(patientId: string, key: string, now: Date) {
    const version = await this.current(key);
    const [answers, known] = await Promise.all([
      this.currentAnswers(patientId, version.id),
      this.known(patientId, version.definition, now),
    ]);
    return this.view(version, answers, known);
  }

  /**
   * Save some answers (a draft: partial is fine). Insert only; an answer equal to the
   * current one is not stored again. Lab values go through the labs module, not here.
   */
  async save(patientId: string, key: string, input: SaveAnswersInput, userId: string, now: Date) {
    const version = await this.current(key);
    if (input.versionId !== version.id) throw new QuestionnaireVersionChangedError();
    const definition = version.definition;

    const problems = validateAnswers(definition, input.answers);
    const fields = new Map(definition.fields.map((f) => [f.key, f]));
    for (const [fieldKey, answer] of Object.entries(input.answers)) {
      if (fields.get(fieldKey)?.kind === 'lab' && 'value' in answer) {
        problems.push({ field: fieldKey, message: 'Analiz dəyəri analizlər bölməsindən daxil edilir' });
      }
    }
    if (problems.length > 0) throw new InvalidAnswersError(problems);

    const [current, known] = await Promise.all([
      this.currentAnswers(patientId, version.id),
      this.known(patientId, definition, now),
    ]);
    const records = Object.entries(input.answers)
      .filter(([fieldKey, answer]) => !sameAnswer(current[fieldKey], answer))
      .map(([fieldKey, answer]) =>
        AnswerRecord.create({ patientId, versionId: version.id, fieldKey, answer, answeredBy: userId }, now),
      );
    await this.answers.insertMany(records);

    for (const r of records) current[r.fieldKey] = r.answer;
    return this.view(version, current, known);
  }

  private async current(key: string): Promise<QuestionnaireVersion> {
    const version = await this.versions.findLatest(key, { includeDraft: this.config.allowDraft });
    if (!version) throw new NotFoundError('Bu anketin təsdiqlənmiş versiyası hələ yoxdur');
    return version;
  }

  private async currentAnswers(patientId: string, versionId: string): Promise<Answers> {
    await this.patients.get(patientId); // 404 for an unknown patient
    const records = await this.answers.current(patientId, versionId);
    return Object.fromEntries(records.map((r) => [r.fieldKey, r.answer]));
  }

  /**
   * Values the patient is not asked for: system fields from the patient record, and lab
   * fields that have a *fresh* result (a stale lab is asked again, CLAUDE.md §6, §8).
   */
  private async known(patientId: string, definition: QuestionnaireSchema, now: Date): Promise<KnownValues> {
    const patient = (await this.patients.get(patientId)).toSnapshot();
    const labs = await this.labs.latest(patientId, now);
    const known: KnownValues = {};
    for (const f of definition.fields) {
      if (f.kind === 'system') {
        known[f.key] = { value: f.source === 'patient.sex' ? patient.sex : calcAge(patient.birthDate, now) };
      } else if (f.kind === 'lab') {
        const lab = labs.find((l) => l.type === f.labType && l.freshness === 'fresh');
        if (lab) known[f.key] = { value: lab.canonicalValue };
      }
    }
    return known;
  }

  private view(version: QuestionnaireVersion, answers: Answers, known: KnownValues) {
    const v = version.toSnapshot();
    return {
      version: {
        id: v.id,
        key: v.key,
        version: v.version,
        title: v.definition.title,
        /** `draft`: the client must show that the content is not clinically approved. */
        status: v.status,
        source: v.source,
      },
      definition: v.definition,
      answers,
      known,
      pages: visiblePages(v.definition, answers, known),
      progress: progress(v.definition, answers, known),
    };
  }
}

function sameAnswer(a: Answer | undefined, b: Answer): boolean {
  return a !== undefined && JSON.stringify(a) === JSON.stringify(b);
}
