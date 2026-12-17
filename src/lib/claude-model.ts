import type Anthropic from '@anthropic-ai/sdk';

/**
 * Single pinned Claude model for every Anthropic call in the app.
 * Side-effect free so tests that mock `@/lib/anthropic` still see real values.
 */
export const CLAUDE_MODEL = 'claude-sonnet-5-5';

type Effort = 'low' | 'medium' | 'high';

/**
 * Shared request fields for every `messages.create` call.
 *
 * - `thinking: between_tools` is Sonnet 5.5's lowest setting: no up-front
 *   thinking, so `max_tokens` is spent on the answer and latency stays close to
 *   the pre-5.5 behaviour. (`disabled` returns a 400 on this model.)
 * - `effort` must be explicit. Use `low` for short classification/extraction
 *   answers and `high` where fidelity matters (translation, formatting).
 * - Sampling parameters (`temperature`, `top_p`, `top_k`) are rejected by the
 *   API; steer behaviour through the prompt instead.
 */
export function claudeRequest(effort: Effort) {
  return {
    model: CLAUDE_MODEL,
    thinking: { type: 'between_tools' as const },
    output_config: { effort },
  };
}

/**
 * Concatenated text of a Claude response, read by block type.
 *
 * Sonnet 5.5 can return `thinking` blocks before the text, so `content[0]` is
 * not safe. Returns '' on a refusal or an empty response so callers keep their
 * existing "empty answer" handling.
 */
export function messageText(message: Pick<Anthropic.Message, 'content'> & { stop_reason?: string | null }): string {
  if (message.stop_reason === 'refusal') {
    console.warn('Claude declined the request (stop_reason: refusal)');
    return '';
  }
  return (message.content ?? [])
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');
}
