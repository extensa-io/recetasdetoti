import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockCreate = vi.hoisted(() => vi.fn());

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn(function () {
    return { messages: { create: mockCreate } };
  }),
}));

const makeTextResponse = (text: string) => ({
  content: [{ type: 'text', text }],
});

describe('anthropic', () => {
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    vi.clearAllMocks();
    process.env.ANTHROPIC_API_KEY = 'test-api-key';
  });

  afterEach(() => {
    process.env = savedEnv;
    vi.resetModules();
  });

  describe('module initialisation', () => {
    it('throws when ANTHROPIC_API_KEY is absent', async () => {
      delete process.env.ANTHROPIC_API_KEY;
      await expect(import('@/lib/anthropic')).rejects.toThrow(
        'ANTHROPIC_API_KEY environment variable is required'
      );
    });

    it('throws when ANTHROPIC_API_KEY is an empty string', async () => {
      process.env.ANTHROPIC_API_KEY = '';
      await expect(import('@/lib/anthropic')).rejects.toThrow(
        'ANTHROPIC_API_KEY environment variable is required'
      );
    });

    it('initialises Anthropic with the API key', async () => {
      process.env.ANTHROPIC_API_KEY = 'my-secret-key';
      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      await import('@/lib/anthropic');
      expect(Anthropic).toHaveBeenCalledWith({ apiKey: 'my-secret-key' });
    });
  });

  describe('generateRecipeResponse', () => {
    describe('successful responses', () => {
      it('returns the text content', async () => {
        mockCreate.mockResolvedValue(makeTextResponse('Here is a recipe…'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        const result = await generateRecipeResponse('How do I cook rice?');
        expect(result).toBe('Here is a recipe…');
      });

      it('passes the prompt as a user message', async () => {
        mockCreate.mockResolvedValue(makeTextResponse('ok'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        await generateRecipeResponse('What is paella?');
        expect(mockCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            messages: [{ role: 'user', content: 'What is paella?' }],
          })
        );
      });

      it('injects context into the system message when provided', async () => {
        mockCreate.mockResolvedValue(makeTextResponse('ok'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        await generateRecipeResponse('Explain step 2', 'Recipe: Tortilla\nSteps: ...');
        expect(mockCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            system: expect.stringContaining('Recipe: Tortilla'),
          })
        );
      });

      it('uses sonnet 5.5 request defaults and no sampling params', async () => {
        mockCreate.mockResolvedValue(makeTextResponse('ok'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        await generateRecipeResponse('hello');
        expect(mockCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            model: 'claude-sonnet-5-5',
            max_tokens: 1500,
            thinking: { type: 'between_tools' },
            output_config: { effort: 'medium' },
          })
        );
        expect(mockCreate.mock.calls[0][0]).not.toHaveProperty('temperature');
      });

      it('mentions the app name in the system prompt', async () => {
        mockCreate.mockResolvedValue(makeTextResponse('ok'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        await generateRecipeResponse('hi');
        expect(mockCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            system: expect.stringContaining('Las Recetas de Toti'),
          })
        );
      });

      it('mentions Spanish or English support', async () => {
        mockCreate.mockResolvedValue(makeTextResponse('ok'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        await generateRecipeResponse('hola');
        expect(mockCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            system: expect.stringContaining('Spanish or English'),
          })
        );
      });
    });

    describe('non-text / empty responses', () => {
      it('returns fallback string when first content block is not text', async () => {
        mockCreate.mockResolvedValue({ content: [{ type: 'image', data: 'abc' }] });
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        const result = await generateRecipeResponse('hi');
        expect(result).toBe('Sorry, I could not generate a response.');
      });

      it('returns fallback string when content array is empty', async () => {
        mockCreate.mockResolvedValue({ content: [] });
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        const result = await generateRecipeResponse('hi');
        expect(result).toBe('Sorry, I could not generate a response.');
      });

      it('returns fallback string on a refusal', async () => {
        mockCreate.mockResolvedValue({ stop_reason: 'refusal', content: [{ type: 'text', text: 'no' }] });
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        expect(await generateRecipeResponse('hi')).toBe('Sorry, I could not generate a response.');
      });

      it('concatenates text blocks and skips leading thinking blocks', async () => {
        mockCreate.mockResolvedValue({
          content: [
            { type: 'thinking', thinking: '', signature: 'sig' },
            { type: 'text', text: 'First' },
            { type: 'text', text: 'Second' },
          ],
        });
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        expect(await generateRecipeResponse('hi')).toBe('FirstSecond');
      });
    });

    describe('API errors', () => {
      it('propagates API errors', async () => {
        mockCreate.mockRejectedValue(new Error('Rate limit exceeded'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        await expect(generateRecipeResponse('hi')).rejects.toThrow('Rate limit exceeded');
      });

      it('propagates network timeout errors', async () => {
        mockCreate.mockRejectedValue(new Error('Network timeout'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        await expect(generateRecipeResponse('hi')).rejects.toThrow('Network timeout');
      });
    });

    describe('concurrent requests', () => {
      it('handles multiple concurrent calls independently', async () => {
        mockCreate.mockResolvedValue(makeTextResponse('pong'));
        const { generateRecipeResponse } = await import('@/lib/anthropic');
        const results = await Promise.all([
          generateRecipeResponse('q1'),
          generateRecipeResponse('q2'),
          generateRecipeResponse('q3'),
        ]);
        expect(results).toEqual(['pong', 'pong', 'pong']);
        expect(mockCreate).toHaveBeenCalledTimes(3);
      });
    });
  });
});
