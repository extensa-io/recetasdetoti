import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEmbed = vi.hoisted(() => vi.fn());

vi.mock('voyageai', () => ({
  VoyageAIClient: vi.fn(function () { return { embed: mockEmbed }; }),
}));

import { EmbeddingService } from '@/server/services/embedding.service';

const makeEmbedResponse = (vectors: number[][], totalTokens = 10) => ({
  data: vectors.map((embedding, index) => ({ index, embedding })),
  usage: { totalTokens },
});

describe('EmbeddingService', () => {
  let service: EmbeddingService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new EmbeddingService();
  });

  // ── getModel ───────────────────────────────────────────────────────────────

  describe('getModel', () => {
    it('returns the configured model name', () => {
      expect(service.getModel()).toBe('voyage-large-2');
    });
  });

  // ── generateEmbedding ──────────────────────────────────────────────────────

  describe('generateEmbedding', () => {
    it('returns embedding and token count for a document', async () => {
      const vec = [0.1, 0.2, 0.3];
      mockEmbed.mockResolvedValue(makeEmbedResponse([vec], 7));

      const result = await service.generateEmbedding('some text');

      expect(result.embedding).toEqual(vec);
      expect(result.tokens).toBe(7);
    });

    it('defaults inputType to "document"', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([[0.1]]));

      await service.generateEmbedding('hello');

      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'document' })
      );
    });

    it('passes "query" inputType when specified', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([[0.1]]));

      await service.generateEmbedding('hello', 'query');

      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'query' })
      );
    });

    it('passes the correct model to the API', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([[0.1]]));

      await service.generateEmbedding('hello');

      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ model: 'voyage-large-2' })
      );
    });

    it('returns zero tokens when usage is absent', async () => {
      mockEmbed.mockResolvedValue({ data: [{ index: 0, embedding: [0.5] }] });

      const result = await service.generateEmbedding('hi');

      expect(result.tokens).toBe(0);
    });

    it('throws when API returns empty data array', async () => {
      mockEmbed.mockResolvedValue({ data: [], usage: { totalTokens: 0 } });

      await expect(service.generateEmbedding('hi')).rejects.toThrow(
        'Failed to generate embedding'
      );
    });

    it('throws when embedding field is missing in response item', async () => {
      mockEmbed.mockResolvedValue({ data: [{ index: 0 }], usage: { totalTokens: 0 } });

      await expect(service.generateEmbedding('hi')).rejects.toThrow(
        'Failed to generate embedding'
      );
    });

    it('throws and logs when the API call rejects', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockEmbed.mockRejectedValue(new Error('API down'));

      await expect(service.generateEmbedding('hi')).rejects.toThrow(
        'Failed to generate embedding: API down'
      );
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  // ── generateBatchEmbeddings ────────────────────────────────────────────────

  describe('generateBatchEmbeddings', () => {
    it('returns all embeddings and total token count', async () => {
      const vecs = [[0.1, 0.2], [0.3, 0.4]];
      mockEmbed.mockResolvedValue(makeEmbedResponse(vecs, 20));

      const result = await service.generateBatchEmbeddings(['text1', 'text2']);

      expect(result.embeddings).toEqual(vecs);
      expect(result.totalTokens).toBe(20);
    });

    it('throws when batch size exceeds 128', async () => {
      const texts = Array.from({ length: 129 }, (_, i) => `text${i}`);

      await expect(service.generateBatchEmbeddings(texts)).rejects.toThrow(
        'Batch size cannot exceed 128 texts'
      );
      expect(mockEmbed).not.toHaveBeenCalled();
    });

    it('allows exactly 128 texts', async () => {
      const texts = Array.from({ length: 128 }, () => 'x');
      const vecs = Array.from({ length: 128 }, () => [0.1]);
      mockEmbed.mockResolvedValue(makeEmbedResponse(vecs, 128));

      const result = await service.generateBatchEmbeddings(texts);
      expect(result.embeddings).toHaveLength(128);
    });

    it('throws when API returns empty data', async () => {
      mockEmbed.mockResolvedValue({ data: [], usage: { totalTokens: 0 } });

      await expect(
        service.generateBatchEmbeddings(['a', 'b'])
      ).rejects.toThrow('Failed to generate batch embeddings');
    });

    it('throws when a data item has no embedding', async () => {
      mockEmbed.mockResolvedValue({
        data: [{ index: 0, embedding: [0.1] }, { index: 1 }],
        usage: { totalTokens: 5 },
      });

      await expect(
        service.generateBatchEmbeddings(['a', 'b'])
      ).rejects.toThrow('Failed to generate batch embeddings');
    });

    it('defaults inputType to "document"', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([[0.1]]));
      await service.generateBatchEmbeddings(['x']);
      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'document' })
      );
    });

    it('returns zero totalTokens when usage is absent', async () => {
      mockEmbed.mockResolvedValue({ data: [{ index: 0, embedding: [0.5] }] });

      const result = await service.generateBatchEmbeddings(['x']);
      expect(result.totalTokens).toBe(0);
    });
  });

  // ── generateRecipeEmbedding ────────────────────────────────────────────────

  describe('generateRecipeEmbedding', () => {
    it('generates a document embedding for recipe content', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([[1, 2, 3]], 15));

      const result = await service.generateRecipeEmbedding('## Recipe\n\nIngredients...');

      expect(result.embedding).toEqual([1, 2, 3]);
      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'document' })
      );
    });

    it('trims content to 32 000 characters max', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([[0.1]]));
      const longContent = 'a'.repeat(40000);

      await service.generateRecipeEmbedding(longContent);

      const call = mockEmbed.mock.calls[0][0];
      expect((call.input as string).length).toBeLessThanOrEqual(32000);
    });

    it('normalises multiple blank lines to single newlines', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([[0.1]]));

      await service.generateRecipeEmbedding('Title\n\n\n\nIngredients');

      const call = mockEmbed.mock.calls[0][0];
      expect(call.input).not.toMatch(/\n\s*\n/);
    });
  });

  // ── generateQueryEmbedding ─────────────────────────────────────────────────

  describe('generateQueryEmbedding', () => {
    it('generates a query embedding with trimmed input', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([[0.5, 0.6]]));

      const result = await service.generateQueryEmbedding('  chicken soup  ');

      expect(result.embedding).toEqual([0.5, 0.6]);
      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'query', input: 'chicken soup' })
      );
    });
  });
});
