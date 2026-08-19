import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockAuth = vi.hoisted(() => vi.fn());
const mockSearchRecipesHybrid = vi.hoisted(() => vi.fn());
const mockGenerateQueryEmbedding = vi.hoisted(() => vi.fn());
const mockLogSearch = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/server/models/recipe.model', () => ({
  searchRecipesHybrid: mockSearchRecipesHybrid,
}));
vi.mock('@/server/services/embedding.service', () => ({
  EmbeddingService: vi.fn(function () {
    return { generateQueryEmbedding: mockGenerateQueryEmbedding };
  }),
}));
vi.mock('@/server/models/search-log.model', () => ({
  logSearch: mockLogSearch,
}));

import { GET } from '@/app/api/search/route';
import { __resetSearchCaches } from '@/server/services/search.service';

// ── helpers ────────────────────────────────────────────────────────────────────

const makeRequest = (params: Record<string, string> = {}) => {
  const url = new URL('http://localhost/api/search');
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new NextRequest(url);
};

const fakeSession = {
  user: { id: '1', email: 'test@example.com', authorization: { isApproved: true, isAdmin: false } },
};
const fakeEmbedding = { embedding: [0.1, 0.2, 0.3], tokens: 3 };
const fakeResults = [
  { title: 'Pasta al Pomodoro', slug: 'pasta_al_pomodoro', score: 0.9, strong: true },
  { title: 'Spaghetti Puttanesca', slug: 'spaghetti_puttanesca', score: 0.8, strong: true },
];

// ── tests ──────────────────────────────────────────────────────────────────────

describe('GET /api/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The service caches embeddings and whole result sets in module state, so
    // without this these tests reuse each other's results and go order-dependent.
    __resetSearchCaches();
    process.env.VOYAGE_API_KEY = 'test-voyage-key';
    mockLogSearch.mockResolvedValue({ toString: () => 'log123' });
  });

  // ── auth ───────────────────────────────────────────────────────────────────

  it('returns 401 when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe('Unauthorized');
  });

  it('returns 401 when session has no user', async () => {
    mockAuth.mockResolvedValue({ user: null });
    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(401);
  });

  // ── input validation ───────────────────────────────────────────────────────

  it('returns 400 when query is empty', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    const res = await GET(makeRequest({ q: '' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe('Search query is required');
  });

  it('returns 400 when query is only whitespace', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    const res = await GET(makeRequest({ q: '   ' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when q param is absent', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    const res = await GET(makeRequest());
    expect(res.status).toBe(400);
  });

  // ── configuration ──────────────────────────────────────────────────────────

  it('returns 503 when VOYAGE_API_KEY is missing', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    delete process.env.VOYAGE_API_KEY;
    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toContain('VOYAGE_API_KEY');
  });

  // ── happy path ─────────────────────────────────────────────────────────────

  it('returns results on successful search', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: fakeResults, reranked: true });

    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.results).toEqual(fakeResults);
    expect(body.data.query).toBe('pasta');
    expect(body.data.pagination.count).toBe(2);
  });

  // The reported bug: weak matches must not sit alongside confident ones.
  it('separates weak matches from strong ones', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({
      results: [
        { title: 'Pargo Rojo', slug: 'pargo_rojo', score: 0.71, strong: true },
        { title: 'Lentejas', slug: 'lentejas', score: 0.44, strong: false },
      ],
      reranked: true,
    });

    const res = await GET(makeRequest({ q: 'pargo' }));
    const body = await res.json();

    expect(body.data.results.map((r: any) => r.slug)).toEqual(['pargo_rojo']);
    expect(body.data.weakResults.map((r: any) => r.slug)).toEqual(['lentejas']);
    expect(body.data.reranked).toBe(true);
    // count reflects everything retrieved, not just the strong subset
    expect(body.data.pagination.count).toBe(2);
  });

  // ── logging ────────────────────────────────────────────────────────────────

  it('logs the search with what it showed, and returns the log id', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({
      results: [
        { _id: 'a', title: 'Pargo Rojo', slug: 'pargo_rojo', score: 0.71, strong: true },
        { _id: 'b', title: 'Lentejas', slug: 'lentejas', score: 0.44, strong: false },
      ],
      reranked: true,
    });

    const res = await GET(makeRequest({ q: 'pargo' }));
    const body = await res.json();

    expect(mockLogSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        query: 'pargo',
        searchType: 'hybrid',
        resultsCount: 2,
        strongCount: 1,
        reranked: true,
        results: [
          { recipeId: 'a', slug: 'pargo_rojo', position: 1, score: 0.71, strong: true },
          { recipeId: 'b', slug: 'lentejas', position: 2, score: 0.44, strong: false },
        ],
      })
    );
    // The client needs this to attribute a click to this exact ranking.
    expect(body.data.searchId).toBe('log123');
  });

  it('records a response time', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: [], reranked: true });

    await GET(makeRequest({ q: 'pasta' }));

    const entry = mockLogSearch.mock.calls[0][0];
    expect(typeof entry.responseTime).toBe('number');
    expect(entry.responseTime).toBeGreaterThanOrEqual(0);
  });

  // The session id in tests is '1', not an ObjectId. An unparseable id must
  // degrade logging rather than throw out of the handler and 500 the search.
  it('still succeeds when the session id is not a valid ObjectId', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: fakeResults, reranked: true });

    const res = await GET(makeRequest({ q: 'pasta' }));

    expect(res.status).toBe(200);
    expect(mockLogSearch.mock.calls[0][0].userId).toBeUndefined();
  });

  it('returns a null searchId when logging fails', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: fakeResults, reranked: true });
    mockLogSearch.mockResolvedValue(null);

    const res = await GET(makeRequest({ q: 'pasta' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.results).toHaveLength(2);
    expect(body.data.searchId).toBeNull();
  });

  it('reports when the reranker did not run', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: fakeResults, reranked: false });

    const res = await GET(makeRequest({ q: 'pasta' }));
    const body = await res.json();

    expect(body.data.reranked).toBe(false);
    expect(body.data.weakResults).toEqual([]);
  });

  it('returns empty results array when nothing matches', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: [], reranked: true });

    const res = await GET(makeRequest({ q: 'xyz_nonexistent' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.results).toEqual([]);
    expect(body.data.pagination.count).toBe(0);
  });

  it('passes cuisine and difficulty filters to hybrid search', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: [], reranked: true });

    await GET(makeRequest({ q: 'pasta', cuisine: 'Italian', difficulty: 'easy' }));

    expect(mockSearchRecipesHybrid).toHaveBeenCalledWith(
      'pasta',
      fakeEmbedding.embedding,
      expect.objectContaining({ cuisine: 'Italian', difficulty: 'easy' })
    );
  });

  it('echoes query and filters in the response', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: [], reranked: true });

    const res = await GET(makeRequest({ q: 'putta', cuisine: 'Italian' }));
    const body = await res.json();
    expect(body.data.query).toBe('putta');
    expect(body.data.filters.cuisine).toBe('Italian');
    expect(body.data.filters.difficulty).toBeUndefined();
  });

  it('caps limit at 100', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: [], reranked: true });

    await GET(makeRequest({ q: 'pasta', limit: '999' }));

    expect(mockSearchRecipesHybrid).toHaveBeenCalledWith(
      'pasta',
      fakeEmbedding.embedding,
      expect.objectContaining({ limit: 100 })
    );
  });

  it('defaults limit to 10', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: [], reranked: true });

    await GET(makeRequest({ q: 'pasta' }));

    expect(mockSearchRecipesHybrid).toHaveBeenCalledWith(
      'pasta',
      fakeEmbedding.embedding,
      expect.objectContaining({ limit: 10 })
    );
  });

  it('generates an embedding from the query before searching', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockResolvedValue({ results: [], reranked: true });

    await GET(makeRequest({ q: 'puttanesca' }));

    expect(mockGenerateQueryEmbedding).toHaveBeenCalledWith('puttanesca');
    expect(mockSearchRecipesHybrid).toHaveBeenCalledWith(
      'puttanesca',
      fakeEmbedding.embedding,
      expect.any(Object)
    );
  });

  // ── infrastructure errors ──────────────────────────────────────────────────

  it('returns 503 when Atlas hybrid search is not supported (codeName)', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    const err = Object.assign(new Error('not supported'), { codeName: 'CommandNotSupported' });
    mockSearchRecipesHybrid.mockRejectedValue(err);

    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('Hybrid search is not available');
  });

  it('returns 503 when error message mentions $scoreFusion', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockRejectedValue(new Error("Unrecognized pipeline stage name: '$scoreFusion'"));

    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('Hybrid search is not available');
  });

  it('returns 503 when error message mentions $rankFusion', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockRejectedValue(new Error("Unrecognized pipeline stage name: '$rankFusion'"));

    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('Hybrid search is not available');
  });

  it('returns 503 when error message mentions unknown top level operator', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockRejectedValue(new Error("unknown top level operator: '$rankFusion'"));

    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(503);
  });

  it('returns 503 when Atlas search index does not exist', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    const err = Object.assign(new Error('index not found'), { codeName: 'IndexNotFound' });
    mockSearchRecipesHybrid.mockRejectedValue(err);

    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('Search index not found');
  });

  it('returns 503 when error message contains "index"', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    mockSearchRecipesHybrid.mockRejectedValue(new Error('index recipe_search_index not found'));

    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(503);
  });

  it('returns 500 with a generic error message on unexpected errors', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockGenerateQueryEmbedding.mockResolvedValue(fakeEmbedding);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSearchRecipesHybrid.mockRejectedValue(new Error('unexpected db failure'));

    const res = await GET(makeRequest({ q: 'pasta' }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
    // Internal error details are not leaked to the client.
    expect(body.error).toBe('Search failed. Please try again.');
    spy.mockRestore();
  });
});
