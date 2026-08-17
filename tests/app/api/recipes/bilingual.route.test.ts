import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockAuth = vi.hoisted(() => vi.fn());
const mockFindOne = vi.hoisted(() => vi.fn());
const mockUpdateOne = vi.hoisted(() => vi.fn());
const mockGenerateBilingualData = vi.hoisted(() => vi.fn());
const mockGenerateRecipeEmbedding = vi.hoisted(() => vi.fn());
const mockGetModel = vi.hoisted(() => vi.fn().mockReturnValue('voyage-4-large'));

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/server/models/recipe.model', () => ({
  getRecipeCollection: vi.fn(async () => ({
    findOne: mockFindOne,
    updateOne: mockUpdateOne,
  })),
}));
vi.mock('@/lib/bilingual', () => ({
  generateBilingualData: mockGenerateBilingualData,
  BILINGUAL_LANGUAGES: new Set(['it', 'fr', 'pt']),
  detectLanguageFromContent: vi.fn().mockReturnValue('it'),
}));
vi.mock('@/server/services/embedding.service', () => ({
  EmbeddingService: vi.fn(function () {
    return {
      generateRecipeEmbedding: mockGenerateRecipeEmbedding,
      getModel: mockGetModel,
    };
  }),
}));

import { POST } from '@/app/api/recipes/[slug]/bilingual/route';

// ── helpers ────────────────────────────────────────────────────────────────────

const makeRequest = () =>
  new NextRequest('http://localhost/api/recipes/ragu/bilingual', { method: 'POST' });

const context = { params: Promise.resolve({ slug: 'ragu' }) };

const adminSession = {
  user: { id: '1', email: 'a@b.com', authorization: { isApproved: true, isAdmin: true } },
};

const recipe = {
  slug: 'ragu',
  title: 'Ragù',
  content: '## Ingredients\n\n- 1 lb ground beef',
  originalContent: '# Ragù\n\n## Ingredienti\n\n- 500g di manzo macinato',
  language: 'it',
  cuisine: 'Italian',
  difficulty: 'medium',
};

const bilingualData = {
  ingredients: [{ original: '500g di manzo macinato', english: '1 lb ground beef' }],
  steps: [],
  vocabLegend: [],
};

describe('POST /api/recipes/[slug]/bilingual', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(adminSession);
    mockFindOne.mockResolvedValue(recipe);
    mockGenerateBilingualData.mockResolvedValue(bilingualData);
    mockGetModel.mockReturnValue('voyage-4-large');
    mockGenerateRecipeEmbedding.mockResolvedValue({ embedding: [0.1, 0.2], tokens: 5 });
    mockUpdateOne.mockResolvedValue({ modifiedCount: 1 });
  });

  it('rejects non-admin callers', async () => {
    mockAuth.mockResolvedValue({
      user: { id: '2', email: 'c@d.com', authorization: { isApproved: true, isAdmin: false } },
    });

    const res = await POST(makeRequest(), context);

    expect(res.status).toBe(403);
    expect(mockUpdateOne).not.toHaveBeenCalled();
  });

  it('saves the generated bilingual data', async () => {
    const res = await POST(makeRequest(), context);

    expect(res.status).toBe(200);
    const [, update] = mockUpdateOne.mock.calls[0];
    expect(update.$set.bilingualData).toEqual(bilingualData);
  });

  // Regression: bilingualData feeds the original-language ingredient names in the
  // embedding card, so generating it invalidates the stored vector. Without this
  // the recipe stays semantically searchable in English only.
  it('regenerates the embedding from the new bilingual data', async () => {
    await POST(makeRequest(), context);

    expect(mockGenerateRecipeEmbedding).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Ragù',
        cuisine: 'Italian',
        bilingualData,
      })
    );

    const [, update] = mockUpdateOne.mock.calls[0];
    expect(update.$set.embedding).toMatchObject({
      vector: [0.1, 0.2],
      model: 'voyage-4-large',
    });
  });

  it('still saves bilingual data when embedding regeneration fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGenerateRecipeEmbedding.mockRejectedValue(new Error('Voyage down'));

    const res = await POST(makeRequest(), context);

    expect(res.status).toBe(200);
    const [, update] = mockUpdateOne.mock.calls[0];
    expect(update.$set.bilingualData).toEqual(bilingualData);
    expect(update.$set.embedding).toBeUndefined();
    spy.mockRestore();
  });

  it('returns 404 when the recipe does not exist', async () => {
    mockFindOne.mockResolvedValue(null);

    const res = await POST(makeRequest(), context);

    expect(res.status).toBe(404);
    expect(mockUpdateOne).not.toHaveBeenCalled();
  });

  it('does not write anything when bilingual generation fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGenerateBilingualData.mockResolvedValue(null);

    const res = await POST(makeRequest(), context);

    expect(res.status).toBe(500);
    expect(mockUpdateOne).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
