import { z } from 'zod';
import { msg } from './text.js';

// AI nutrition assistant (CLAUDE.md §10, §12): explains approved information and suggests
// substitutions within the approved lists. Never a clinical decision. Product limits, not clinical values.
export const ASSISTANT_LIMITS = {
  /** Longest patient message (characters). */
  messageMaxChars: 1000,
  /** Patient questions per patient per day (cost and abuse bound). */
  perDay: 30,
  /** Earlier messages sent back to the model as conversation history. */
  historyMessages: 10,
} as const;

export const askAssistantSchema = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1, msg('assistant_empty'))
    .max(ASSISTANT_LIMITS.messageMaxChars, msg('assistant_too_long', { max: ASSISTANT_LIMITS.messageMaxChars })),
});
export type AskAssistantInput = z.infer<typeof askAssistantSchema>;

export type AssistantRole = 'patient' | 'assistant';
