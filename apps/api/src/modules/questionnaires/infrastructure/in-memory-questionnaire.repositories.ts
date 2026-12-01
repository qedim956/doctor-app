import { ConflictError } from '../../../common/errors.js';
import { AnswerRecord } from '../domain/answer-record.js';
import type {
  QuestionnaireAnswerRepository,
  QuestionnaireVersionRepository,
} from '../domain/questionnaire.repositories.js';
import { QuestionnaireVersion } from '../domain/questionnaire-version.js';

/** Test doubles with the same semantics as the Drizzle adapters. */
export class InMemoryQuestionnaireVersionRepository implements QuestionnaireVersionRepository {
  private readonly rows: QuestionnaireVersion[] = [];

  async insert(version: QuestionnaireVersion): Promise<void> {
    const s = version.toSnapshot();
    if (this.rows.some((r) => r.toSnapshot().key === s.key && r.toSnapshot().version === s.version)) {
      throw new ConflictError('Bu anket versiyası artıq mövcuddur');
    }
    this.rows.push(QuestionnaireVersion.restore(s));
  }

  async findById(id: string): Promise<QuestionnaireVersion | null> {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  async findLatest(key: string, { includeDraft }: { includeDraft: boolean }): Promise<QuestionnaireVersion | null> {
    const candidates = this.rows
      .map((r) => r.toSnapshot())
      .filter((s) => s.key === key && (includeDraft || s.status === 'approved'))
      .sort((a, b) => b.version - a.version);
    return candidates[0] ? QuestionnaireVersion.restore(candidates[0]) : null;
  }
}

export class InMemoryQuestionnaireAnswerRepository implements QuestionnaireAnswerRepository {
  readonly rows: AnswerRecord[] = [];

  async insertMany(records: AnswerRecord[]): Promise<void> {
    this.rows.push(...records.map((r) => AnswerRecord.restore(r.toSnapshot())));
  }

  async current(patientId: string, versionId: string): Promise<AnswerRecord[]> {
    const latest = new Map<string, AnswerRecord>();
    for (const r of await this.history(patientId, versionId)) latest.set(r.fieldKey, r); // oldest first → newest wins
    return [...latest.values()];
  }

  async history(patientId: string, versionId: string): Promise<AnswerRecord[]> {
    return this.rows
      .filter((r) => r.toSnapshot().patientId === patientId && r.toSnapshot().versionId === versionId)
      .sort((a, b) => a.toSnapshot().answeredAt.getTime() - b.toSnapshot().answeredAt.getTime());
  }
}
