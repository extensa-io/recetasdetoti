import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockToArray = vi.hoisted(() => vi.fn());
const mockAggregate = vi.hoisted(() => vi.fn(() => ({ toArray: mockToArray })));
const mockDbCollection = vi.hoisted(() => vi.fn(() => ({ aggregate: mockAggregate })));

vi.mock('@/lib/mongodb', () => ({
  getDb: vi.fn().mockResolvedValue({ collection: mockDbCollection }),
}));

import { searchRecipesHybrid } from '@/server/models/recipe.model';

// ── helpers ────────────────────────────────────────────────────────────────────

const fakeVector = [0.1, 0.2, 0.3];

const getPipeline = () => mockAggregate.mock.calls[0][0] as any[];
const getScoreFusion = () => getPipeline()[0].$scoreFusion;
const getTextSearch = () => getScoreFusion().input.pipelines.text[0].$search;
const getVectorSearch = () => getScoreFusion().input.pipelines.vector[0].$vectorSearch;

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

  it('uses $scoreFusion as the first stage', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getPipeline()[0]).toHaveProperty('$scoreFusion');
  });

  it('uses 50/50 weights for vector and text', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getScoreFusion().combination.weights).toEqual({ vector: 0.5, text: 0.5 });
  });

  it('projects only the required fields', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    const project = getPipeline()[2].$project;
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
    const expected = [{ title: 'Pasta', slug: 'pasta' }];
    mockToArray.mockResolvedValue(expected);
    const result = await searchRecipesHybrid('pasta', fakeVector);
    expect(result).toEqual(expected);
  });

  // ── limit ──────────────────────────────────────────────────────────────────

  it('respects the limit option in the $limit stage', async () => {
    await searchRecipesHybrid('pasta', fakeVector, { limit: 5 });
    expect(getPipeline()[1]).toEqual({ $limit: 5 });
  });

  it('defaults limit to 10', async () => {
    await searchRecipesHybrid('pasta', fakeVector);
    expect(getPipeline()[1]).toEqual({ $limit: 10 });
  });

  it('over-fetches candidates inside sub-pipelines relative to limit', async () => {
    await searchRecipesHybrid('pasta', fakeVector, { limit: 5 });
    // innerLimit = max(5*3, 30) = 30
    expect(getVectorSearch().limit).toBe(30);
    expect(getPipeline()[0].$scoreFusion.input.pipelines.text[1].$limit).toBe(30);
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
