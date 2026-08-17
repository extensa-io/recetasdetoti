import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockToArray = vi.hoisted(() => vi.fn());
const mockAggregate = vi.hoisted(() => vi.fn(() => ({ toArray: mockToArray })));
const mockDbCollection = vi.hoisted(() => vi.fn(() => ({ aggregate: mockAggregate })));

vi.mock('@/lib/mongodb', () => ({
  getDb: vi.fn().mockResolvedValue({ collection: mockDbCollection }),
}));

import {
  searchRecipesHybrid,
  suggestRecipes,
  STRONG_MATCH_THRESHOLD,
} from '@/server/models/recipe.model';

// ── helpers ────────────────────────────────────────────────────────────────────

const fakeVector = [0.1, 0.2, 0.3];

const getPipeline = (call = 0) => mockAggregate.mock.calls[call][0] as any[];

/** Find a stage by its operator key, so tests survive stage reordering. */
const getStage = (name: string, call = 0) =>
  getPipeline(call).find((stage) => name in stage)?.[name];

const getRankFusion = () => getPipeline()[0].$rankFusion;
const getTextSearch = () => getRankFusion().input.pipelines.text[0].$search;
const getVectorSearch = () => getRankFusion().input.pipelines.vector[0].$vectorSearch;

// ── tests ──────────────────────────────────────────────────────────────────────

describe('searchRecipesHybrid', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockToArray.mockResolvedValue([]);
  });

  // ── pipeline shape ─────────────────────────────────────────────────────────

  it('runs a MongoDB aggregation pipeline', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(mockAggregate).toHaveBeenCalledTimes(1);
    expect(Array.isArray(getPipeline())).toBe(true);
  });

  it('uses $rankFusion as the first stage', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getPipeline()[0]).toHaveProperty('$rankFusion');
  });

  it('uses 50/50 weights for vector and text', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getRankFusion().combination.weights).toEqual({ vector: 0.5, text: 0.5 });
  });

  it('projects only the required fields', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    const project = getStage('$project');
    expect(project).toMatchObject({
      title: 1,
      slug: 1,
      difficulty: 1,
      cuisine: 1,
      rating: 1,
      reviewCount: 1,
    });
  });

  it('uses recipe_vector_index for the vector sub-pipeline', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getVectorSearch().index).toBe('recipe_vector_index');
    expect(getVectorSearch().path).toBe('embedding.vector');
  });

  it('uses recipe_search_index for the text sub-pipeline', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getTextSearch().index).toBe('recipe_search_index');
  });

  it('passes the query vector to $vectorSearch', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getVectorSearch().queryVector).toEqual(fakeVector);
  });

  it('returns the toArray result', async () => {
    mockToArray.mockResolvedValue([{ title: 'Pasta', slug: 'pasta', score: 0.9 }]);
    const { results } = await searchRecipesHybrid('pasta', fakeVector);
    expect(results).toEqual([
      { title: 'Pasta', slug: 'pasta', score: 0.9, strong: true },
    ]);
  });

  // ── reranking ──────────────────────────────────────────────────────────────

  it('reranks the fused candidates with a Voyage cross-encoder', async () => {
    await searchRecipesHybrid('pargo', fakeVector);

    expect(getStage('$rerank')).toMatchObject({
      model: 'rerank-2.5',
      query: { text: 'pargo' },
      path: ['title', 'searchText'],
    });
  });

  it('guarantees searchText exists, since $rerank errors on a missing path', async () => {
    await searchRecipesHybrid('pargo', fakeVector);
    expect(getStage('$set')).toEqual({ searchText: { $ifNull: ['$searchText', ''] } });
  });

  it('marks results at or above the threshold as strong', async () => {
    mockToArray.mockResolvedValue([
      { title: 'Pargo', slug: 'pargo', score: STRONG_MATCH_THRESHOLD },
      { title: 'Lentejas', slug: 'lentejas', score: STRONG_MATCH_THRESHOLD - 0.01 },
    ]);

    const { results, reranked } = await searchRecipesHybrid('pargo', fakeVector);

    expect(reranked).toBe(true);
    expect(results.map((r) => r.strong)).toEqual([true, false]);
  });

  it('treats a missing score as weak rather than strong', async () => {
    mockToArray.mockResolvedValue([{ title: 'X', slug: 'x' }]);
    const { results } = await searchRecipesHybrid('pargo', fakeVector);
    expect(results[0].strong).toBe(false);
  });

  it('skips $rerank when disabled', async () => {
    await searchRecipesHybrid('pasta', fakeVector, { rerank: false });
    expect(getStage('$rerank')).toBeUndefined();
  });

  // $rerank is an Atlas-only Preview feature; search must degrade, not fail.
  it('falls back to unreranked fusion when $rerank errors', async () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockToArray
      .mockRejectedValueOnce(new Error('$rerank is not enabled'))
      .mockResolvedValueOnce([{ title: 'Pasta', slug: 'pasta', score: 0.03 }]);

    const { results, reranked } = await searchRecipesHybrid('pasta', fakeVector);

    expect(reranked).toBe(false);
    expect(mockAggregate).toHaveBeenCalledTimes(2);
    expect(getStage('$rerank', 1)).toBeUndefined();
    // Fusion scores are rank-derived and not comparable to the threshold, so
    // nothing is demoted on the fallback path despite the low score.
    expect(results[0].strong).toBe(true);
    spy.mockRestore();
  });

  // ── limit ──────────────────────────────────────────────────────────────────

  it('respects the limit option in the $limit stage', async () => {
    await searchRecipesHybrid('pasta', fakeVector, { limit: 5 });
    expect(getStage('$limit')).toBe(5);
  });

  it('defaults limit to 10', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getStage('$limit')).toBe(10);
  });

  it('over-fetches candidates inside sub-pipelines relative to limit', async () => {
    await searchRecipesHybrid('pasta', fakeVector, { limit: 5 });
    // innerLimit = max(5*6, 60) = 60
    expect(getVectorSearch().limit).toBe(60);
    expect(getPipeline()[0].$rankFusion.input.pipelines.text[1].$limit).toBe(60);
  });

  // ── wildcard term generation ───────────────────────────────────────────────

  it('appends * to each query term for wildcard matching', async () => {
    await searchRecipesHybrid('putta', fakeVector);
    const wildcardQuery = getTextSearch().compound.should[1].wildcard.query;
    expect(wildcardQuery).toEqual(['putta*']);
  });

  it('generates wildcard terms for multi-word queries', async () => {
    await searchRecipesHybrid('pasta recipes', fakeVector);
    const wildcardQuery = getTextSearch().compound.should[1].wildcard.query;
    expect(wildcardQuery).toEqual(['pasta*', 'recipes*']);
  });

  it('lowercases query terms for wildcard matching', async () => {
    await searchRecipesHybrid('PASTA', fakeVector);
    const wildcardQuery = getTextSearch().compound.should[1].wildcard.query;
    expect(wildcardQuery).toEqual(['pasta*']);
  });

  it('filters out single-character tokens from wildcard terms', async () => {
    await searchRecipesHybrid('a pasta', fakeVector);
    const wildcardQuery = getTextSearch().compound.should[1].wildcard.query;
    expect(wildcardQuery).toEqual(['pasta*']); // 'a' is removed
  });

  it('includes the raw query in the fuzzy text search clause', async () => {
    await searchRecipesHybrid('putta', fakeVector);
    const fuzzyClause = getTextSearch().compound.should[0].text;
    expect(fuzzyClause.query).toBe('putta');
    expect(fuzzyClause.fuzzy).toEqual({ maxEdits: 1 });
    expect(fuzzyClause.path).toContain('title');
    expect(fuzzyClause.path).toContain('content');
    expect(fuzzyClause.path).toContain('searchText');
  });

  it('requires at least one should clause to match', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getTextSearch().compound.minimumShouldMatch).toBe(1);
  });

  // ── filters ────────────────────────────────────────────────────────────────

  it('adds cuisine filter to both text and vector sub-pipelines', async () => {
    await searchRecipesHybrid('pasta', fakeVector, { cuisine: 'Italian' });

    expect(getTextSearch().compound.filter).toContainEqual(
      expect.objectContaining({ equals: { path: 'cuisine', value: 'Italian' } })
    );
    expect(getVectorSearch().filter.$and).toContainEqual({ cuisine: { $eq: 'Italian' } });
  });

  it('adds difficulty filter to both text and vector sub-pipelines', async () => {
    await searchRecipesHybrid('pasta', fakeVector, { difficulty: 'easy' });

    expect(getTextSearch().compound.filter).toContainEqual(
      expect.objectContaining({ equals: { path: 'difficulty', value: 'easy' } })
    );
    expect(getVectorSearch().filter.$and).toContainEqual({ difficulty: { $eq: 'easy' } });
  });

  it('adds both cuisine and difficulty filters together', async () => {
    await searchRecipesHybrid('pasta', fakeVector, { cuisine: 'Italian', difficulty: 'hard' });

    const textFilters = getTextSearch().compound.filter;
    expect(textFilters).toHaveLength(2);

    const vectorFilter = getVectorSearch().filter.$and;
    expect(vectorFilter).toHaveLength(2);
  });

  it('omits filter entirely when no cuisine or difficulty is provided', async () => {
    await searchRecipesHybrid('pasta', fakeVector);

    expect(getTextSearch().compound.filter).toBeUndefined();
    expect(getVectorSearch().filter).toBeUndefined();
  });
});

// ── suggestRecipes ─────────────────────────────────────────────────────────────

describe('suggestRecipes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockToArray.mockResolvedValue([]);
  });

  it('queries the autocomplete mapping on title', async () => {
    await suggestRecipes('parg');

    const pipeline = getPipeline();
    expect(pipeline[0].$search.index).toBe('recipe_search_index');

    const clauses = pipeline[0].$search.compound.should;
    expect(clauses).toHaveLength(2);
    for (const clause of clauses) {
      expect(clause.autocomplete).toMatchObject({
        query: 'parg',
        path: 'title',
        tokenOrder: 'sequential',
      });
    }
  });

  // A single fuzzy clause ranked a one-edit match as highly as an exact prefix,
  // putting "Chicken Parm" above "Pargo Rojo" for "parg".
  it('boosts the exact-prefix clause above the fuzzy fallback', async () => {
    await suggestRecipes('parg');

    const [exact, fuzzy] = getPipeline()[0].$search.compound.should;
    expect(exact.autocomplete.score).toEqual({ boost: { value: 5 } });
    expect(exact.autocomplete.fuzzy).toBeUndefined();
    expect(fuzzy.autocomplete.fuzzy).toEqual({ maxEdits: 1, prefixLength: 1 });
    expect(fuzzy.autocomplete.score).toBeUndefined();
  });

  // This runs on every keystroke: it must not embed, fuse or rerank.
  it('does not embed, fuse or rerank', async () => {
    await suggestRecipes('parg');

    const stages = getPipeline().flatMap((s: any) => Object.keys(s));
    expect(stages).not.toContain('$rankFusion');
    expect(stages).not.toContain('$rerank');
    expect(stages).not.toContain('$vectorSearch');
  });

  it('skips the query entirely for fewer than 2 characters', async () => {
    expect(await suggestRecipes('p')).toEqual([]);
    expect(await suggestRecipes(' ')).toEqual([]);
    expect(await suggestRecipes('')).toEqual([]);
    expect(mockAggregate).not.toHaveBeenCalled();
  });

  it('trims the incoming prefix', async () => {
    await suggestRecipes('  parg  ');
    expect(getPipeline()[0].$search.compound.should[0].autocomplete.query).toBe('parg');
  });

  it('applies the limit and defaults to 8', async () => {
    await suggestRecipes('parg');
    expect(getStage('$limit')).toBe(8);

    vi.clearAllMocks();
    mockToArray.mockResolvedValue([]);
    await suggestRecipes('parg', 3);
    expect(getStage('$limit')).toBe(3);
  });

  it('returns _id as a string so results can cross to the client', async () => {
    mockToArray.mockResolvedValue([
      { _id: { toString: () => 'abc123' }, slug: 'pargo_rojo', title: 'Pargo Rojo', cuisine: 'Puerto Rican' },
    ]);

    const result = await suggestRecipes('parg');

    expect(result).toEqual([
      { _id: 'abc123', slug: 'pargo_rojo', title: 'Pargo Rojo', cuisine: 'Puerto Rican' },
    ]);
  });
});
