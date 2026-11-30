import type { AnswerRecord } from './answer-record.js';
import type { QuestionnaireVersion } from './questionnaire-version.js';

export const QUESTIONNAIRE_VERSION_REPOSITORY = Symbol('QUESTIONNAIRE_VERSION_REPOSITORY');
export const QUESTIONNAIRE_ANSWER_REPOSITORY = Symbol('QUESTIONNAIRE_ANSWER_REPOSITORY');

export interface QuestionnaireVersionRepository {
  /** ConflictError if this key + version already exists (versions are immutable). */
  insert(version: QuestionnaireVersion): Promise<void>;
  findById(id: string): Promise<QuestionnaireVersion | null>;
  /** Newest version of `key`; drafts only when `includeDraft` (never in production, §2.1). */
  findLatest(key: string, options: { includeDraft: boolean }): Promise<QuestionnaireVersion | null>;
}

export interface QuestionnaireAnswerRepository {
  /** All records of one save, atomically. */
  insertMany(records: AnswerRecord[]): Promise<void>;
  /** Latest record per field for this patient and version. */
  current(patientId: string, versionId: string): Promise<AnswerRecord[]>;
  /** Every record, oldest first (doctor's history view). */
  history(patientId: string, versionId: string): Promise<AnswerRecord[]>;
}
