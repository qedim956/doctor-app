import { randomUUID } from 'node:crypto';
import type { AssistantRole, PageQuery } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';

/** One message of the patient's AI assistant conversation (CLAUDE.md §10, §12). Insert only. */
export type AssistantMessage = {
  id: string;
  patientId: string;
  role: AssistantRole;
  text: string;
  /** Patient messages: who wrote it. */
  authorUserId: string | null;
  /** Assistant messages: provenance (CLAUDE.md §10 AI reliability); never health data in logs. */
  model: string | null;
  promptVersion: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: Date;
};

export function newAssistantMessage(
  input: Pick<AssistantMessage, 'patientId' | 'role' | 'text'> & Partial<Pick<AssistantMessage, 'authorUserId' | 'model' | 'promptVersion' | 'inputTokens' | 'outputTokens'>>,
  now: Date,
): AssistantMessage {
  return {
    id: randomUUID(),
    authorUserId: null,
    model: null,
    promptVersion: null,
    inputTokens: null,
    outputTokens: null,
    ...input,
    text: input.text.trim(),
    createdAt: now,
  };
}

export const ASSISTANT_REPOSITORY = Symbol('ASSISTANT_REPOSITORY');

export interface AssistantRepository {
  /** Both messages of one exchange, together. */
  insertMany(messages: AssistantMessage[]): Promise<void>;
  /** Newest first, after the page cursor; up to `limit + 1` (the extra one says "more"). */
  listByPatient(patientId: string, page: PageQuery): Promise<AssistantMessage[]>;
  countPatientMessagesSince(patientId: string, since: Date): Promise<number>;
}

export const ASSISTANT_PROVIDER = Symbol('ASSISTANT_PROVIDER');

export type AssistantTurn = { role: 'user' | 'assistant'; text: string };

export interface AssistantProvider {
  /** `context` is app data for this turn only; `history` and `question` are untrusted patient text. */
  answer(input: { system: string; history: AssistantTurn[]; context: string; question: string }): Promise<{
    text: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  }>;
}

export type AssistantPrompt = { version: string; text: string; approval: 'approved' | 'requires_approval' };
export const ASSISTANT_PROMPT = Symbol('ASSISTANT_PROMPT');

export class AssistantError extends DomainError {
  constructor(
    message: string,
    override readonly code: string,
  ) {
    super(message);
  }
}
