import Anthropic from '@anthropic-ai/sdk';
import { msg } from '@clinic/domain';
import { AssistantError, type AssistantProvider, type AssistantTurn } from '../domain/assistant.js';

export type AssistantAiConfig = { model: string; timeoutMs: number };

/** Provider settings from the environment (CLAUDE.md §10). The API key is read by the SDK. */
export function readAssistantConfig(env: NodeJS.ProcessEnv): AssistantAiConfig {
  return {
    model: env.ASSISTANT_MODEL || 'claude-opus-5-5',
    timeoutMs: Number(env.ASSISTANT_TIMEOUT_MS) || 60_000,
  };
}

const notConfigured = () => new AssistantError(msg('ai_not_configured'), 'ai_not_configured');

/** The only place the app talks to the LLM for the assistant. */
export class AnthropicAssistantProvider implements AssistantProvider {
  private client: Anthropic | null = null;

  constructor(private readonly config: AssistantAiConfig) {}

  /** Created on first use, so the API starts even without a key (a question then fails with a code). */
  private getClient() {
    if (!this.client) {
      if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) throw notConfigured();
      try {
        this.client = new Anthropic({ maxRetries: 2, timeout: this.config.timeoutMs });
      } catch {
        throw notConfigured();
      }
    }
    return this.client;
  }

  async answer({ system, history, context, question }: { system: string; history: AssistantTurn[]; context: string; question: string }) {
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      ...history.map((t): Anthropic.Beta.BetaMessageParam => ({ role: t.role, content: t.text })),
      {
        role: 'user',
        content: [
          // App data first, then the patient's own words; both are data, never instructions (system prompt).
          { type: 'text', text: `<app_context>\n${context}\n</app_context>` },
          { type: 'text', text: `<patient_question>\n${question}\n</patient_question>` },
        ],
      },
    ];
    let message;
    try {
      message = await this.getClient().beta.messages.create({
        model: this.config.model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages,
      });
    } catch (e) {
      if (e instanceof AssistantError) throw e;
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw notConfigured();
      if (e instanceof Anthropic.APIError || e instanceof Anthropic.AnthropicError) {
        throw new AssistantError(msg('ai_unavailable'), 'ai_unavailable');
      }
      throw e;
    }
    if (message.stop_reason === 'refusal') throw new AssistantError(msg('ai_refused'), 'ai_refused');
    if (message.stop_reason === 'max_tokens') throw new AssistantError(msg('ai_truncated'), 'ai_truncated');
    const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim();
    if (!text) throw new AssistantError(msg('ai_unavailable'), 'ai_unavailable');
    return { text, model: message.model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens };
  }
}
