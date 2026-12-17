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

describe('ingredients', () => {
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

  describe('extractIngredientLines', () => {
    it('pulls bullet lines under an Ingredients heading', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = [
        '# Ingredients',
        '- 1 onion',
        '- 2 cups flour',
      ].join('\n');
      expect(extractIngredientLines(content)).toEqual([
        '1 onion',
        '2 cups flour',
      ]);
    });

    it('keeps collecting across sub-group headings inside Ingredients', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = [
        '## Ingredients',
        '### For the fish',
        '- 2 red snappers',
        '### For the mojo',
        '- 1 avocado',
        '## Preparation Steps',
        '### Fry the fish',
        '- not an ingredient',
      ].join('\n');
      expect(extractIngredientLines(content)).toEqual([
        '2 red snappers',
        '1 avocado',
      ]);
    });

    it('supports * bullets as well as - bullets', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = ['## Ingredients', '* 3 eggs', '- salt'].join('\n');
      expect(extractIngredientLines(content)).toEqual(['3 eggs', 'salt']);
    });

    it('matches the Ingredients heading at any level and case-insensitively', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = ['### INGREDIENTS', '- butter'].join('\n');
      expect(extractIngredientLines(content)).toEqual(['butter']);
    });

    it('stops collecting when a non-ingredient heading follows', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = [
        '# Ingredients',
        '- 1 onion',
        '# Preparation Steps',
        '- Chop the onion',
        '- Fry it',
      ].join('\n');
      expect(extractIngredientLines(content)).toEqual(['1 onion']);
    });

    it('collects across multiple ingredient headings', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = [
        '# Ingredients for the dough',
        '- flour',
        '# Preparation',
        '- knead',
        '# Ingredients for the sauce',
        '- tomato',
      ].join('\n');
      expect(extractIngredientLines(content)).toEqual(['flour', 'tomato']);
    });

    it('ignores bullets before any heading', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = ['- stray line', '# Ingredients', '- real'].join('\n');
      expect(extractIngredientLines(content)).toEqual(['real']);
    });

    it('skips blank bullet content and trims whitespace', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = ['# Ingredients', '-   ', '-   1 onion  '].join('\n');
      expect(extractIngredientLines(content)).toEqual(['1 onion']);
    });

    it('returns an empty array when there is no ingredients section', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      const content = ['# Preparation Steps', '- do a thing'].join('\n');
      expect(extractIngredientLines(content)).toEqual([]);
    });

    it('returns an empty array for empty content', async () => {
      const { extractIngredientLines } = await import('@/lib/ingredients');
      expect(extractIngredientLines('')).toEqual([]);
    });
  });

  describe('consolidateIngredients', () => {
    it('returns an empty list without calling Claude when nothing to merge', async () => {
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'Empty', ingredients: [] },
      ]);
      expect(result).toEqual([]);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns an empty list for no recipes at all', async () => {
      const { consolidateIngredients } = await import('@/lib/ingredients');
      expect(await consolidateIngredients([])).toEqual([]);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('parses a JSON array response into consolidated ingredients', async () => {
      mockCreate.mockResolvedValue(
        makeTextResponse(
          JSON.stringify([
            { amount: '4', item: 'onions' },
            { amount: '2 cups', item: 'flour' },
          ])
        )
      );
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'A', ingredients: ['1 onion'] },
        { title: 'B', ingredients: ['3 onions', '2 cups flour'] },
      ]);
      expect(result).toEqual([
        { amount: '4', item: 'onions' },
        { amount: '2 cups', item: 'flour' },
      ]);
    });

    it('uses claude-sonnet-5-5 without sampling params', async () => {
      mockCreate.mockResolvedValue(makeTextResponse('[]'));
      const { consolidateIngredients } = await import('@/lib/ingredients');
      await consolidateIngredients([{ title: 'A', ingredients: ['1 onion'] }]);
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'claude-sonnet-5-5',
          thinking: { type: 'between_tools' },
        })
      );
      expect(mockCreate.mock.calls[0][0]).not.toHaveProperty('temperature');
    });

    it('sends only recipes that have ingredients, with titles and bullets', async () => {
      mockCreate.mockResolvedValue(makeTextResponse('[]'));
      const { consolidateIngredients } = await import('@/lib/ingredients');
      await consolidateIngredients([
        { title: 'Soup', ingredients: ['1 onion'] },
        { title: 'Empty', ingredients: [] },
      ]);
      const arg = mockCreate.mock.calls[0][0];
      const userContent = arg.messages[0].content as string;
      expect(userContent).toContain('1 recipe');
      expect(userContent).toContain('Recipe: Soup');
      expect(userContent).toContain('- 1 onion');
      expect(userContent).not.toContain('Recipe: Empty');
    });

    it('tolerates code fences and surrounding prose', async () => {
      mockCreate.mockResolvedValue(
        makeTextResponse(
          'Here you go:\n```json\n[{"amount":"","item":"salt"}]\n```\nEnjoy!'
        )
      );
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'A', ingredients: ['salt to taste'] },
      ]);
      expect(result).toEqual([{ amount: '', item: 'salt' }]);
    });

    it('defaults a missing or non-string amount to an empty string and trims values', async () => {
      mockCreate.mockResolvedValue(
        makeTextResponse(
          JSON.stringify([
            { item: '  butter  ' },
            { amount: 42, item: 'eggs' },
            { amount: '  1 kg ', item: ' flour ' },
          ])
        )
      );
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'A', ingredients: ['x'] },
      ]);
      expect(result).toEqual([
        { amount: '', item: 'butter' },
        { amount: '', item: 'eggs' },
        { amount: '1 kg', item: 'flour' },
      ]);
    });

    it('drops entries without a usable item', async () => {
      mockCreate.mockResolvedValue(
        makeTextResponse(
          JSON.stringify([
            { amount: '1', item: '' },
            { amount: '1', item: '   ' },
            { amount: '1' },
            null,
            'nope',
            { amount: '2', item: 'sugar' },
          ])
        )
      );
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'A', ingredients: ['x'] },
      ]);
      expect(result).toEqual([{ amount: '2', item: 'sugar' }]);
    });

    it('returns an empty list when the response has no JSON array', async () => {
      mockCreate.mockResolvedValue(makeTextResponse('I could not do that.'));
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'A', ingredients: ['x'] },
      ]);
      expect(result).toEqual([]);
    });

    it('returns an empty list when the JSON is malformed', async () => {
      mockCreate.mockResolvedValue(makeTextResponse('[{ broken '));
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'A', ingredients: ['x'] },
      ]);
      expect(result).toEqual([]);
    });

    it('returns an empty list when the parsed JSON is not an array', async () => {
      mockCreate.mockResolvedValue(makeTextResponse('{"item":"onion"}'));
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'A', ingredients: ['x'] },
      ]);
      expect(result).toEqual([]);
    });

    it('returns an empty list when the first content block is not text', async () => {
      mockCreate.mockResolvedValue({ content: [{ type: 'image', data: 'x' }] });
      const { consolidateIngredients } = await import('@/lib/ingredients');
      const result = await consolidateIngredients([
        { title: 'A', ingredients: ['x'] },
      ]);
      expect(result).toEqual([]);
    });

    it('propagates API errors', async () => {
      mockCreate.mockRejectedValue(new Error('Rate limit exceeded'));
      const { consolidateIngredients } = await import('@/lib/ingredients');
      await expect(
        consolidateIngredients([{ title: 'A', ingredients: ['x'] }])
      ).rejects.toThrow('Rate limit exceeded');
    });
  });
});
