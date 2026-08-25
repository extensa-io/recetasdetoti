import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockSearchRecipesHybrid = vi.hoisted(() => vi.fn());
const mockGenerateQueryEmbedding = vi.hoisted(() => vi.fn());
const mockRecipeToArray = vi.hoisted(() => vi.fn());
const mockRecipeFind = vi.hoisted(() => vi.fn(() => ({ toArray: mockRecipeToArray })));
const mockLogFindOne = vi.hoisted(() => vi.fn());

vi.mock('@/server/models/recipe.model', () => ({
  searchRecipesHybrid: mockSearchRecipesHybrid,
  getRecipeCollection: vi.fn().mockResolvedValue({ find: mockRecipeFind }),
}));
vi.mock('@/server/models/search-log.model', () => ({
  getSearchLogCollection: vi.fn().mockResolvedValue({ findOne: mockLogFindOne }),
}));
vi.mock('@/server/services/embedding.service', () => ({
  EmbeddingService: vi.fn(function () {
    return { generateQueryEmbedding: mockGenerateQueryEmbedding };
  }),
}));

import {
  runSearch,
  rehydrateSearch,
  serializeResults,
  classifySearchError,
  unavailable,
  SearchUnavailableError,
  __resetSearchCaches,
  REHYDRATE_MAX_AGE_MS,
} from '@/server/services/search.service';

// ── fixtures ───────────────────────────────────────────────────────────────────

const RECIPE_A = new ObjectId();
const RECIPE_B = new ObjectId();
const USER_ID = new ObjectId();
const SEARCH_ID = new ObjectId();

const hybridResults = [
  { _id: RECIPE_A, title: 'Pargo Rojo', slug: 'pargo_rojo', cuisine: 'peruvian', score: 0.9, strong: true },
  { _id: RECIPE_B, title: 'Crab Cakes', slug: 'crab_cakes', score: 0.44, strong: false },
];

// ── tests ──────────────────────────────────────────────────────────────────────

describe('runSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetSearchCaches();
    process.env.VOYAGE_API_KEY = 'test-key';
    mockGenerateQueryEmbedding.mockResolvedValue({ embedding: [0.1, 0.2], tokens: 2 });
    mockSearchRecipesHybrid.mockResolvedValue({ results: hybridResults, reranked: true });
  });

  afterEach(() => vi.useRealTimers());

  it('splits results on the relevance threshold', async () => {
    const { strong, weak } = await runSearch({ query: 'pargo' });
    expect(strong.map((r) => r.slug)).toEqual(['pargo_rojo']);
    expect(weak.map((r) => r.slug)).toEqual(['crab_cakes']);
  });

  it('keeps every result strong when the reranker did not run', async () => {
    mockSearchRecipesHybrid.mockResolvedValue({
      results: hybridResults.map((r) => ({ ...r, strong: true })),
      reranked: false,
    });
    const { strong, weak, reranked } = await runSearch({ query: 'pargo' });
    expect(strong).toHaveLength(2);
    expect(weak).toHaveLength(0);
    expect(reranked).toBe(false);
  });

  it('throws not-configured without a Voyage key, before calling anything', async () => {
    delete process.env.VOYAGE_API_KEY;
    await expect(runSearch({ query: 'pargo' })).rejects.toBeInstanceOf(SearchUnavailableError);
    expect(mockSearchRecipesHybrid).not.toHaveBeenCalled();
  });

  it('reuses the cached result set for a repeated search', async () => {
    await runSearch({ query: 'pargo' });
    await runSearch({ query: 'pargo' });
    expect(mockSearchRecipesHybrid).toHaveBeenCalledTimes(1);
    expect(mockGenerateQueryEmbedding).toHaveBeenCalledTimes(1);
  });

  it('treats different filters as different searches', async () => {
    await runSearch({ query: 'pargo' });
    await runSearch({ query: 'pargo', cuisine: 'peruvian' });
    await runSearch({ query: 'pargo', difficulty: 'easy' });
    await runSearch({ query: 'pargo', limit: 25 });
    expect(mockSearchRecipesHybrid).toHaveBeenCalledTimes(4);
  });

  it('is case- and whitespace-insensitive when keying the cache', async () => {
    await runSearch({ query: 'Pargo' });
    await runSearch({ query: '  pargo  ' });
    expect(mockSearchRecipesHybrid).toHaveBeenCalledTimes(1);
  });

  it('re-runs the search once the result cache entry expires', async () => {
    vi.useFakeTimers();
    await runSearch({ query: 'pargo' });
    vi.advanceTimersByTime(61 * 1000);
    await runSearch({ query: 'pargo' });
    expect(mockSearchRecipesHybrid).toHaveBeenCalledTimes(2);
    // The embedding cache has a longer TTL, so Voyage is still only called once.
    expect(mockGenerateQueryEmbedding).toHaveBeenCalledTimes(1);
  });

  it('forwards filters and limit to the model layer', async () => {
    await runSearch({ query: 'pargo', cuisine: 'peruvian', difficulty: 'easy', limit: 5 });
    expect(mockSearchRecipesHybrid).toHaveBeenCalledWith('pargo', [0.1, 0.2], {
      cuisine: 'peruvian',
      difficulty: 'easy',
      limit: 5,
    });
  });
});

describe('classifySearchError', () => {
  it.each([
    ['CommandNotSupported codeName', { codeName: 'CommandNotSupported', message: 'x' }],
    ['not supported', new Error('operation not supported')],
    ['$rankFusion', new Error('$rankFusion is unavailable')],
    ['$scoreFusion', new Error('$scoreFusion is unavailable')],
    ['unrecognized stage', new Error('Unrecognized pipeline stage name: $rerank')],
    ['unknown operator', new Error('unknown top level operator')],
  ])('maps %s to atlas-unsupported', (_label, error) => {
    expect(classifySearchError(error)?.code).toBe('atlas-unsupported');
  });

  it.each([
    ['IndexNotFound codeName', { codeName: 'IndexNotFound', message: 'x' }],
    ['index in the message', new Error('index not found for recipe_search_index')],
    ['no such index', new Error('no such index recipe_vector_index')],
    ['unknown search index', new Error('unknown search index name')],
  ])('maps %s to index-missing', (_label, error) => {
    expect(classifySearchError(error)?.code).toBe('index-missing');
  });

  // A bare `message.includes('index')` reported unrelated failures to the user
  // as a missing index, which sent them looking in Atlas for nothing.
  it.each([
    ['a timeout naming the index', new Error('operation exceeded time limit on recipe_search_index')],
    ['a write conflict', new Error('WriteConflict while building index entry')],
  ])('does not classify %s as index-missing', (_label, error) => {
    expect(classifySearchError(error)).toBeNull();
  });

  it('returns null for an ordinary failure so the caller can 500', () => {
    expect(classifySearchError(new Error('socket hang up'))).toBeNull();
  });

  it('passes an already-typed error straight through', () => {
    const error = unavailable('not-configured');
    expect(classifySearchError(error)).toBe(error);
  });
});

describe('serializeResults', () => {
  it('maps ObjectId to string so results can cross to a client component', () => {
    const [first] = serializeResults(hybridResults as any);
    expect(first._id).toBe(RECIPE_A.toString());
    expect(typeof first._id).toBe('string');
  });
});

describe('rehydrateSearch', () => {
  const recentLog = {
    _id: SEARCH_ID,
    userId: USER_ID,
    createdAt: new Date(),
    reranked: true,
    results: [
      { recipeId: RECIPE_B, slug: 'crab_cakes', position: 2, score: 0.44, strong: false },
      { recipeId: RECIPE_A, slug: 'pargo_rojo', position: 1, score: 0.9, strong: true },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockLogFindOne.mockResolvedValue(recentLog);
    mockRecipeToArray.mockResolvedValue([
      { _id: RECIPE_A, slug: 'pargo_rojo', title: 'Pargo Rojo', cuisine: 'peruvian' },
      { _id: RECIPE_B, slug: 'crab_cakes', title: 'Crab Cakes' },
    ]);
  });

  it('replays the logged ranking in position order, not storage order', async () => {
    const replayed = await rehydrateSearch({ searchId: SEARCH_ID.toString(), userId: USER_ID });
    expect(replayed?.strong.map((r) => r.slug)).toEqual(['pargo_rojo']);
    expect(replayed?.weak.map((r) => r.slug)).toEqual(['crab_cakes']);
    expect(replayed?.reranked).toBe(true);
  });

  it('never runs the search pipeline', async () => {
    await rehydrateSearch({ searchId: SEARCH_ID.toString(), userId: USER_ID });
    expect(mockSearchRecipesHybrid).not.toHaveBeenCalled();
    expect(mockGenerateQueryEmbedding).not.toHaveBeenCalled();
  });

  it('scopes the log lookup to the user, so one user cannot replay another', async () => {
    await rehydrateSearch({ searchId: SEARCH_ID.toString(), userId: USER_ID });
    expect(mockLogFindOne).toHaveBeenCalledWith({ _id: SEARCH_ID, userId: USER_ID });
  });

  it('returns null for a log older than the age bound, so a stale link re-searches', async () => {
    mockLogFindOne.mockResolvedValue({
      ...recentLog,
      createdAt: new Date(Date.now() - REHYDRATE_MAX_AGE_MS - 1000),
    });
    expect(await rehydrateSearch({ searchId: SEARCH_ID.toString() })).toBeNull();
  });

  it('returns null when the log is missing or belongs to someone else', async () => {
    mockLogFindOne.mockResolvedValue(null);
    expect(await rehydrateSearch({ searchId: SEARCH_ID.toString() })).toBeNull();
  });

  it('returns null for a malformed searchId without querying', async () => {
    expect(await rehydrateSearch({ searchId: 'nope' })).toBeNull();
    expect(mockLogFindOne).not.toHaveBeenCalled();
  });

  it('drops a recipe deleted since the search was logged', async () => {
    mockRecipeToArray.mockResolvedValue([
      { _id: RECIPE_A, slug: 'pargo_rojo', title: 'Pargo Rojo', cuisine: 'peruvian' },
    ]);
    const replayed = await rehydrateSearch({ searchId: SEARCH_ID.toString() });
    expect(replayed?.strong).toHaveLength(1);
    expect(replayed?.weak).toHaveLength(0);
  });

  it('returns null rather than throwing when the lookup fails', async () => {
    mockLogFindOne.mockRejectedValue(new Error('connection lost'));
    expect(await rehydrateSearch({ searchId: SEARCH_ID.toString() })).toBeNull();
  });
});

describe('unavailableMessage', () => {
  it('resolves a known code', async () => {
    const { unavailableMessage } = await import('@/server/services/search.service');
    expect(unavailableMessage('index-missing')).toContain('Search index not found');
  });

  it('does not echo an unknown code back to the page', async () => {
    const { unavailableMessage } = await import('@/server/services/search.service');
    expect(unavailableMessage('<script>alert(1)</script>')).toBe(
      'Search is currently unavailable.'
    );
    expect(unavailableMessage(undefined)).toBe('Search is currently unavailable.');
  });
});
