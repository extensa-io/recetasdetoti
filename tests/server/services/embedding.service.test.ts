import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEmbed = vi.hoisted(() => vi.fn());

vi.mock('voyageai', () => ({
  VoyageAIClient: vi.fn(function () { return { embed: mockEmbed }; }),
}));

import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  EmbeddingService,
} from '@/server/services/embedding.service';

const makeEmbedResponse = (vectors: number[][], totalTokens = 10) => ({
  data: vectors.map((embedding, index) => ({ index, embedding })),
  usage: { totalTokens },
});

/** A correctly sized vector — the service rejects any other length. */
const vec = (fill = 0.1) => Array.from({ length: EMBEDDING_DIMENSIONS }, () => fill);

const recipe = {
  title: 'Fried Red Snapper',
  content: '## Ingredients\n\n- 2 whole red snappers\n- 3 cloves garlic\n\n## Preparation Steps\n\n1. Fry.',
  cuisine: 'Puerto Rican',
};

describe('EmbeddingService', () => {
  let service: EmbeddingService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new EmbeddingService();
  });

  // ── getModel ───────────────────────────────────────────────────────────────

  describe('getModel', () => {
    it('returns the configured model name', () => {
      expect(service.getModel()).toBe(EMBEDDING_MODEL);
    });

    it('is configured for a voyage-4 multilingual model', () => {
      expect(EMBEDDING_MODEL).toBe('voyage-4-large');
      expect(EMBEDDING_DIMENSIONS).toBe(1024);
    });
  });

  // ── generateEmbedding ──────────────────────────────────────────────────────

  describe('generateEmbedding', () => {
    it('returns embedding and token count for a document', async () => {
      const v = vec(0.2);
      mockEmbed.mockResolvedValue(makeEmbedResponse([v], 7));

      const result = await service.generateEmbedding('some text');

      expect(result.embedding).toEqual(v);
      expect(result.tokens).toBe(7);
    });

    it('defaults inputType to "document"', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([vec()]));

      await service.generateEmbedding('hello');

      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'document' })
      );
    });

    it('passes "query" inputType when specified', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([vec()]));

      await service.generateEmbedding('hello', 'query');

      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'query' })
      );
    });

    it('passes the model and output dimension to the API', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([vec()]));

      await service.generateEmbedding('hello');

      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({
          model: EMBEDDING_MODEL,
          outputDimension: EMBEDDING_DIMENSIONS,
        })
      );
    });

    it('rejects a vector whose dimension does not match the index', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockEmbed.mockResolvedValue(makeEmbedResponse([[0.1, 0.2, 0.3]]));

      await expect(service.generateEmbedding('hi')).rejects.toThrow(
        `Expected ${EMBEDDING_DIMENSIONS}-dimension embedding`
      );
      spy.mockRestore();
    });

    it('returns zero tokens when usage is absent', async () => {
      mockEmbed.mockResolvedValue({ data: [{ index: 0, embedding: vec() }] });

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
      const vecs = [vec(0.1), vec(0.3)];
      mockEmbed.mockResolvedValue(makeEmbedResponse(vecs, 20));

      const result = await service.generateBatchEmbeddings(['text1', 'text2']);

      expect(result.embeddings).toEqual(vecs);
      expect(result.totalTokens).toBe(20);
    });

    it('passes the model and output dimension to the API', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([vec()]));

      await service.generateBatchEmbeddings(['x']);

      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({
          model: EMBEDDING_MODEL,
          outputDimension: EMBEDDING_DIMENSIONS,
        })
      );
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
      const vecs = Array.from({ length: 128 }, () => vec());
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
        data: [{ index: 0, embedding: vec() }, { index: 1 }],
        usage: { totalTokens: 5 },
      });

      await expect(
        service.generateBatchEmbeddings(['a', 'b'])
      ).rejects.toThrow('Failed to generate batch embeddings');
    });

    it('defaults inputType to "document"', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([vec()]));
      await service.generateBatchEmbeddings(['x']);
      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'document' })
      );
    });

    it('returns zero totalTokens when usage is absent', async () => {
      mockEmbed.mockResolvedValue({ data: [{ index: 0, embedding: vec() }] });

      const result = await service.generateBatchEmbeddings(['x']);
      expect(result.totalTokens).toBe(0);
    });
  });

  // ── generateRecipeEmbedding ────────────────────────────────────────────────

  describe('generateRecipeEmbedding', () => {
    it('generates a document embedding from the recipe card', async () => {
      const v = vec(0.4);
      mockEmbed.mockResolvedValue(makeEmbedResponse([v], 15));

      const result = await service.generateRecipeEmbedding(recipe);

      expect(result.embedding).toEqual(v);
      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'document' })
      );
    });

    it('embeds the card, not the raw markdown', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([vec()]));

      await service.generateRecipeEmbedding(recipe);

      const input = mockEmbed.mock.calls[0][0].input as string;
      expect(input).toContain('Fried Red Snapper');
      expect(input).toContain('Cuisine: Puerto Rican');
      expect(input).toContain('red snappers');
      // Preparation steps are excluded: they are near-identical corpus-wide and
      // were what collapsed the old whole-document vectors toward one centroid.
      expect(input).not.toContain('Fry.');
      expect(input).not.toContain('Preparation Steps');
    });

    it('keeps the card far below the model context limit', async () => {
      mockEmbed.mockResolvedValue(makeEmbedResponse([vec()]));
      const longContent = `## Ingredients\n\n${'- flour\n'.repeat(5000)}`;

      await service.generateRecipeEmbedding({ title: 'Big', content: longContent });

      const input = mockEmbed.mock.calls[0][0].input as string;
      expect(input.length).toBeLessThanOrEqual(4000);
    });
  });

  // ── generateQueryEmbedding ─────────────────────────────────────────────────

  describe('generateQueryEmbedding', () => {
    it('generates a query embedding with trimmed input', async () => {
      const v = vec(0.6);
      mockEmbed.mockResolvedValue(makeEmbedResponse([v]));

      const result = await service.generateQueryEmbedding('  chicken soup  ');

      expect(result.embedding).toEqual(v);
      expect(mockEmbed).toHaveBeenCalledWith(
        expect.objectContaining({ inputType: 'query', input: 'chicken soup' })
      );
    });
  });
});
