import { randomUUID } from 'node:crypto';
import { type Answer, answerSchema } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';

type AnswerRecordProps = {
  id: string;
  patientId: string;
  versionId: string;
  fieldKey: string;
  answer: Answer;
  /** The user who entered it: the patient, or a doctor pre-filling (plan §6.1.6). */
  answeredBy: string;
  answeredAt: Date;
};

/**
 * One saved answer. Insert only: a changed answer is a new record, the current answer
 * is the latest one per field, so the full history stays (medical facts are not edited).
 */
export class AnswerRecord {
  private constructor(private readonly props: AnswerRecordProps) {}

  static create(
    input: { patientId: string; versionId: string; fieldKey: string; answer: unknown; answeredBy: string },
    now: Date,
  ): AnswerRecord {
    const answer = answerSchema.safeParse(input.answer);
    if (!answer.success) throw new DomainError(`Cavab formatı düzgün deyil: ${input.fieldKey}`);
    if (input.fieldKey.length === 0) throw new DomainError('Sual açarı boşdur');
    return new AnswerRecord({
      id: randomUUID(),
      patientId: input.patientId,
      versionId: input.versionId,
      fieldKey: input.fieldKey,
      answer: answer.data,
      answeredBy: input.answeredBy,
      answeredAt: now,
    });
  }

  static restore(props: AnswerRecordProps): AnswerRecord {
    return new AnswerRecord(props);
  }

  get fieldKey() {
    return this.props.fieldKey;
  }
  get answer() {
    return this.props.answer;
  }

  toSnapshot(): AnswerRecordProps {
    return { ...this.props };
  }

  toJSON() {
    return { ...this.props };
  }
}
