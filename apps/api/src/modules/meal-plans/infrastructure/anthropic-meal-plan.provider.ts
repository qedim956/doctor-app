import Anthropic from '@anthropic-ai/sdk';
import { AI_MEAL_PLAN_JSON_SCHEMA } from '@clinic/domain';
import { AiProviderError, type MealPlanProvider, type ProviderResult } from '../domain/meal-plan.js';

export type AiConfig = { model: string; timeoutMs: number };

/** Provider settings from the environment (CLAUDE.md §10). The API key is read by the SDK. */
export function readAiConfig(env: NodeJS.ProcessEnv): AiConfig {
  return {
    model: env.MEAL_PLAN_MODEL || 'claude-opus-5-5',
    timeoutMs: Number(env.MEAL_PLAN_TIMEOUT_MS) || 300_000,
  };
}

/** The only place the app talks to the LLM for meal plans. */
export class AnthropicMealPlanProvider implements MealPlanProvider {
  private client: Anthropic | null = null;

  constructor(private readonly config: AiConfig) {}

  /** Created on first use, so the API starts even without a key (generation then fails with a code). */
  private getClient() {
    if (!this.client) {
      if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
        throw new AiProviderError('AI xidməti qurulmayıb (API açarı).', 'ai_not_configured');
      }
      try {
        this.client = new Anthropic({ maxRetries: 2, timeout: this.config.timeoutMs });
      } catch {
        throw new AiProviderError('AI xidməti qurulmayıb (API açarı).', 'ai_not_configured');
      }
    }
    return this.client;
  }

  async propose({ system, user }: { system: string; user: string }): Promise<ProviderResult> {
    let message;
    try {
      const stream = this.getClient().beta.messages.stream({
        model: this.config.model,
        max_tokens: 32000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: AI_MEAL_PLAN_JSON_SCHEMA } },
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: user }],
      });
      message = await stream.finalMessage();
    } catch (e) {
      if (e instanceof AiProviderError) throw e;
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
        throw new AiProviderError('AI xidməti qurulmayıb (API açarı).', 'ai_not_configured');
      }
      if (e instanceof Anthropic.APIError || e instanceof Anthropic.AnthropicError) {
        throw new AiProviderError('AI xidməti hazırda cavab vermir.', 'ai_unavailable');
      }
      throw e;
    }
    if (message.stop_reason === 'refusal') throw new AiProviderError('AI sorğunu rədd etdi.', 'ai_refused');
    if (message.stop_reason === 'max_tokens') throw new AiProviderError('AI cavabı yarımçıq qaldı.', 'ai_truncated');

    const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = null; // fails the schema → counted as an invalid attempt
    }
    return { raw, model: message.model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens };
  }
}
