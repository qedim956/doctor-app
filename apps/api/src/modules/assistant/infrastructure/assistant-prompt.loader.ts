import { readFileSync } from 'node:fs';
import type { AssistantPrompt } from '../domain/assistant.js';

/**
 * Current prompt. A change is a new file with a new version (CLAUDE.md §10: prompt versioning).
 * Approved 2026-12-20 by Dr. Leyla Elmarlı Babayeva (rules, emergency list and wording, 30 questions
 * a day, conversations visible to the patient only). A changed text needs a new approval.
 */
export const ASSISTANT_PROMPT_FILE = { version: 'assistant.v1', path: 'content/ai/assistant.v1.md', approval: 'approved' } as const;

// Same relative path from src/ and dist/: modules/assistant/infrastructure → apps/api
const read = (file: string) => readFileSync(new URL(`../../../../${file}`, import.meta.url), 'utf8');

export function loadAssistantPrompt(): AssistantPrompt {
  return { version: ASSISTANT_PROMPT_FILE.version, text: read(ASSISTANT_PROMPT_FILE.path), approval: ASSISTANT_PROMPT_FILE.approval };
}
