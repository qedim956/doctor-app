import { readFileSync } from 'node:fs';
import type { AssistantPrompt } from '../domain/assistant.js';

/**
 * Current prompt. A change is a new file with a new version (CLAUDE.md §10: prompt versioning).
 * `requires_approval`: the clinical owner has not approved the assistant's rules yet, so it runs
 * only with the development flag (CLAUDE.md §7: draft content never runs for real patients).
 */
export const ASSISTANT_PROMPT_FILE = { version: 'assistant.v1', path: 'content/ai/assistant.v1.md', approval: 'requires_approval' } as const;

// Same relative path from src/ and dist/: modules/assistant/infrastructure → apps/api
const read = (file: string) => readFileSync(new URL(`../../../../${file}`, import.meta.url), 'utf8');

export function loadAssistantPrompt(): AssistantPrompt {
  return { version: ASSISTANT_PROMPT_FILE.version, text: read(ASSISTANT_PROMPT_FILE.path), approval: ASSISTANT_PROMPT_FILE.approval };
}
