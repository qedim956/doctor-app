import { randomUUID } from 'node:crypto';
import {
  defineQuestionnaire,
  QuestionnaireDefinitionError,
  type QuestionnaireSchema,
} from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';

type QuestionnaireVersionProps = {
  id: string;
  key: string;
  version: number;
  status: 'draft' | 'approved';
  source: string;
  approvedBy: string | null;
  approvedAt: Date | null;
  /** The full, validated definition (CLAUDE.md §7: clinical content is versioned data). */
  definition: QuestionnaireSchema;
  createdAt: Date;
};

/** One immutable version of a questionnaire. A change is a new version, never an edit. */
export class QuestionnaireVersion {
  private constructor(private readonly props: QuestionnaireVersionProps) {}

  /** Validates the raw JSON with the domain engine; returns warnings for release review. */
  static create(raw: unknown, now: Date): { version: QuestionnaireVersion; warnings: string[] } {
    let defined: ReturnType<typeof defineQuestionnaire>;
    try {
      defined = defineQuestionnaire(raw);
    } catch (e) {
      if (e instanceof QuestionnaireDefinitionError) throw new DomainError(e.message);
      throw e;
    }
    const d = defined.schema;
    return {
      version: new QuestionnaireVersion({
        id: randomUUID(),
        key: d.key,
        version: d.version,
        status: d.status,
        source: d.source,
        approvedBy: d.approvedBy ?? null,
        approvedAt: d.approvedAt ? new Date(d.approvedAt) : null,
        definition: d,
        createdAt: now,
      }),
      warnings: defined.warnings,
    };
  }

  static restore(props: QuestionnaireVersionProps): QuestionnaireVersion {
    return new QuestionnaireVersion(props);
  }

  get id() {
    return this.props.id;
  }
  get definition() {
    return this.props.definition;
  }
  get status() {
    return this.props.status;
  }

  toSnapshot(): QuestionnaireVersionProps {
    return { ...this.props };
  }

  toJSON() {
    return { ...this.props };
  }
}
