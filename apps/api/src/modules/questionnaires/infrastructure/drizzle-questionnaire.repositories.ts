import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq } from 'drizzle-orm';
import { ConflictError } from '../../../common/errors.js';
import { type Db, DB } from '../../../db/db.module.js';
import { isUniqueViolation } from '../../../db/pg-errors.js';
import { AnswerRecord } from '../domain/answer-record.js';
import type {
  QuestionnaireAnswerRepository,
  QuestionnaireVersionRepository,
} from '../domain/questionnaire.repositories.js';
import { QuestionnaireVersion } from '../domain/questionnaire-version.js';
import { questionnaireAnswersTable } from './questionnaire-answers.table.js';
import { questionnaireSchemasTable } from './questionnaire-schemas.table.js';

@Injectable()
export class DrizzleQuestionnaireVersionRepository implements QuestionnaireVersionRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(version: QuestionnaireVersion): Promise<void> {
    try {
      await this.db.insert(questionnaireSchemasTable).values(version.toSnapshot());
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictError('Bu anket versiyası artıq mövcuddur');
      throw e;
    }
  }

  async findById(id: string): Promise<QuestionnaireVersion | null> {
    const [row] = await this.db
      .select()
      .from(questionnaireSchemasTable)
      .where(eq(questionnaireSchemasTable.id, id))
      .limit(1);
    return row ? QuestionnaireVersion.restore(row) : null;
  }

  async findLatest(key: string, { includeDraft }: { includeDraft: boolean }): Promise<QuestionnaireVersion | null> {
    const [row] = await this.db
      .select()
      .from(questionnaireSchemasTable)
      .where(
        and(
          eq(questionnaireSchemasTable.key, key),
          includeDraft ? undefined : eq(questionnaireSchemasTable.status, 'approved'),
        ),
      )
      .orderBy(desc(questionnaireSchemasTable.version))
      .limit(1);
    return row ? QuestionnaireVersion.restore(row) : null;
  }
}

@Injectable()
export class DrizzleQuestionnaireAnswerRepository implements QuestionnaireAnswerRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertMany(records: AnswerRecord[]): Promise<void> {
    if (records.length === 0) return;
    await this.db.insert(questionnaireAnswersTable).values(records.map((r) => r.toSnapshot()));
  }

  async current(patientId: string, versionId: string): Promise<AnswerRecord[]> {
    // Postgres DISTINCT ON: first row per field_key in the ORDER BY = the newest answer.
    const rows = await this.db
      .selectDistinctOn([questionnaireAnswersTable.fieldKey])
      .from(questionnaireAnswersTable)
      .where(
        and(eq(questionnaireAnswersTable.patientId, patientId), eq(questionnaireAnswersTable.versionId, versionId)),
      )
      .orderBy(questionnaireAnswersTable.fieldKey, desc(questionnaireAnswersTable.answeredAt), desc(questionnaireAnswersTable.id));
    return rows.map((r) => AnswerRecord.restore(r));
  }

  async history(patientId: string, versionId: string): Promise<AnswerRecord[]> {
    const rows = await this.db
      .select()
      .from(questionnaireAnswersTable)
      .where(
        and(eq(questionnaireAnswersTable.patientId, patientId), eq(questionnaireAnswersTable.versionId, versionId)),
      )
      .orderBy(asc(questionnaireAnswersTable.answeredAt), asc(questionnaireAnswersTable.fieldKey));
    return rows.map((r) => AnswerRecord.restore(r));
  }
}
