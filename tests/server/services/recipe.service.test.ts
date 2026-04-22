import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockFindById        = vi.hoisted(() => vi.fn());
const mockFind            = vi.hoisted(() => vi.fn());
const mockSearch          = vi.hoisted(() => vi.fn());
const mockCreate          = vi.hoisted(() => vi.fn());
const mockUpdate          = vi.hoisted(() => vi.fn());
const mockDelete          = vi.hoisted(() => vi.fn());
const mockCount           = vi.hoisted(() => vi.fn());
const mockFindByTitle     = vi.hoisted(() => vi.fn());
const mockGetCuisineStats = vi.hoisted(() => vi.fn());
const mockGetDiffStats    = vi.hoisted(() => vi.fn());

const mockGenerateQueryEmbedding = vi.hoisted(() => vi.fn());
const mockInsertOne              = vi.hoisted(() => vi.fn().mockResolvedValue({}));

vi.mock('@/server/repositories/recipe.repository', () => ({
  RecipeRepository: vi.fn(function () {
    return {
      findById:           mockFindById,
      find:               mockFind,
      search:             mockSearch,
      create:             mockCreate,
      update:             mockUpdate,
      delete:             mockDelete,
      count:              mockCount,
      findByTitle:        mockFindByTitle,
      getCuisineStats:    mockGetCuisineStats,
      getDifficultyStats: mockGetDiffStats,
    };
  }),
}));

vi.mock('@/server/services/embedding.service', () => ({
  EmbeddingService: vi.fn(function () {
    return { generateQueryEmbedding: mockGenerateQueryEmbedding };
  }),
}));

vi.mock('@/server/models/search-log.model', () => ({
  getSearchLogCollection: vi.fn().mockResolvedValue({ insertOne: mockInsertOne }),
}));

vi.mock('@/server/models/recipe.model', () => ({
  getRecipeCollection: vi.fn().mockResolvedValue({
    aggregate: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) }),
  }),
}));

import { RecipeService } from '@/server/services/recipe.service';

// ── helpers ────────────────────────────────────────────────────────────────────

const makeRecipe = (overrides: Record<string, any> = {}) => ({
  _id: new ObjectId(),
  title: 'Paella',
  slug: 'paella',
  content: 'content',
  cuisine: 'Spanish',
  difficulty: 'medium' as const,
  rating: 4.0,
  reviewCount: 10,
  ...overrides,
});

const makePaginatedResult = (recipes: any[]) => ({
  data: recipes,
  total: recipes.length,
  page: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
});

// ── tests ──────────────────────────────────────────────────────────────────────

describe('RecipeService', () => {
  let service: RecipeService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new RecipeService();

    mockSearch.mockResolvedValue(makePaginatedResult([]));
    mockFind.mockResolvedValue([]);
    mockCount.mockResolvedValue(0);
    mockFindById.mockResolvedValue(null);
    mockFindByTitle.mockResolvedValue(null);
    mockGetCuisineStats.mockResolvedValue([]);
    mockGetDiffStats.mockResolvedValue([]);
  });

  // ── getRecipeById ──────────────────────────────────────────────────────────

  describe('getRecipeById', () => {
    it('returns the recipe when found', async () => {
      const recipe = makeRecipe();
      mockFindById.mockResolvedValue(recipe);
      expect(await service.getRecipeById(recipe._id.toString())).toEqual(recipe);
    });

    it('returns null when not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.getRecipeById(new ObjectId().toString())).toBeNull();
    });
  });

  // ── createRecipe ───────────────────────────────────────────────────────────

  describe('createRecipe', () => {
    it('creates a recipe with default values', async () => {
      const created = makeRecipe();
      mockCreate.mockResolvedValue(created);

      const result = await service.createRecipe({ title: 'Paella', slug: 'paella', content: 'x' });

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ rating: 0, reviewCount: 0 })
      );
      expect(result).toEqual(created);
    });

    it('sets createdBy as ObjectId when userId provided', async () => {
      mockCreate.mockResolvedValue(makeRecipe());
      const userId = new ObjectId().toString();

      await service.createRecipe({ title: 'T', slug: 's', content: 'c' }, userId);

      const [data] = mockCreate.mock.calls[0];
      expect(data.createdBy).toBeInstanceOf(ObjectId);
      expect(data.createdBy.toString()).toBe(userId);
    });
  });

  // ── updateRecipe ───────────────────────────────────────────────────────────

  describe('updateRecipe', () => {
    it('delegates to repo update', async () => {
      const updated = makeRecipe({ title: 'Updated' });
      mockUpdate.mockResolvedValue(updated);

      expect(await service.updateRecipe(updated._id.toString(), { title: 'Updated' })).toEqual(updated);
    });
  });

  // ── deleteRecipe ───────────────────────────────────────────────────────────

  describe('deleteRecipe', () => {
    it('returns true when deleted', async () => {
      mockDelete.mockResolvedValue(true);
      expect(await service.deleteRecipe(new ObjectId().toString())).toBe(true);
    });

    it('returns false when not found', async () => {
      mockDelete.mockResolvedValue(false);
      expect(await service.deleteRecipe(new ObjectId().toString())).toBe(false);
    });
  });

  // ── getPopularRecipes ──────────────────────────────────────────────────────

  describe('getPopularRecipes', () => {
    it('returns popular recipes sorted by rating', async () => {
      const recipes = [makeRecipe()];
      mockFind.mockResolvedValue(recipes);

      const result = await service.getPopularRecipes(5);

      expect(result).toEqual(recipes);
      expect(mockFind).toHaveBeenCalledWith(
        {},
        expect.objectContaining({ sort: { rating: -1, reviewCount: -1 }, limit: 5 })
      );
    });
  });

  // ── getRecentRecipes ───────────────────────────────────────────────────────

  describe('getRecentRecipes', () => {
    it('returns recent recipes sorted by createdAt', async () => {
      mockFind.mockResolvedValue([makeRecipe()]);
      await service.getRecentRecipes(3);
      expect(mockFind).toHaveBeenCalledWith(
        {},
        expect.objectContaining({ sort: { createdAt: -1 }, limit: 3 })
      );
    });
  });

  // ── getRecipesByCuisine ────────────────────────────────────────────────────

  describe('getRecipesByCuisine', () => {
    it('queries by cuisine', async () => {
      mockFind.mockResolvedValue([]);
      await service.getRecipesByCuisine('Italian', 8);
      expect(mockFind).toHaveBeenCalledWith(
        { cuisine: 'Italian' },
        expect.objectContaining({ sort: { rating: -1 }, limit: 8 })
      );
    });
  });

  // ── getSimilarRecipes ──────────────────────────────────────────────────────

  describe('getSimilarRecipes', () => {
    it('returns empty array when recipe not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.getSimilarRecipes(new ObjectId().toString())).toEqual([]);
    });

    it('queries by cuisine excluding current recipe', async () => {
      const recipe = makeRecipe({ cuisine: 'Italian' });
      mockFindById.mockResolvedValue(recipe);
      mockFind.mockResolvedValue([makeRecipe()]);

      const result = await service.getSimilarRecipes(recipe._id.toString(), 4);

      expect(result).toHaveLength(1);
      const [filter] = mockFind.mock.calls[0];
      expect(filter.cuisine).toBe('Italian');
      expect(filter._id?.$ne?.toString()).toBe(recipe._id.toString());
    });
  });

  // ── getRecipeByTitle ───────────────────────────────────────────────────────

  describe('getRecipeByTitle', () => {
    it('delegates to repo', async () => {
      const recipe = makeRecipe();
      mockFindByTitle.mockResolvedValue(recipe);
      expect(await service.getRecipeByTitle('Paella')).toEqual(recipe);
    });
  });

  // ── getTotalCount / getImportedCount ───────────────────────────────────────

  describe('getTotalCount', () => {
    it('returns count from repo', async () => {
      mockCount.mockResolvedValue(42);
      expect(await service.getTotalCount()).toBe(42);
    });
  });

  describe('getImportedCount', () => {
    it('counts only markdown_import source', async () => {
      mockCount.mockResolvedValue(15);
      await service.getImportedCount();
      expect(mockCount).toHaveBeenCalledWith({ source: 'markdown_import' });
    });
  });

  // ── getStatsByCuisine / getStatsByDifficulty ───────────────────────────────

  describe('getStatsByCuisine', () => {
    it('delegates to repo getCuisineStats', async () => {
      const stats = [{ _id: 'Italian', count: 5, avgRating: 4.1 }];
      mockGetCuisineStats.mockResolvedValue(stats);
      expect(await service.getStatsByCuisine()).toEqual(stats);
    });
  });

  describe('getStatsByDifficulty', () => {
    it('delegates to repo getDifficultyStats', async () => {
      const stats = [{ _id: 'easy', count: 10 }];
      mockGetDiffStats.mockResolvedValue(stats);
      expect(await service.getStatsByDifficulty()).toEqual(stats);
    });
  });

  // ── searchRecipes (text) ───────────────────────────────────────────────────

  describe('searchRecipes — text mode', () => {
    it('returns recipes for a text query', async () => {
      const recipes = [makeRecipe()];
      mockSearch.mockResolvedValue(makePaginatedResult(recipes));

      const result = await service.searchRecipes({ query: 'paella', searchType: 'text' });

      expect(result.recipes).toEqual(recipes);
      expect(result.searchType).toBe('text');
    });

    it('applies cuisine filter', async () => {
      mockSearch.mockResolvedValue(makePaginatedResult([]));

      await service.searchRecipes({ query: 'q', cuisine: 'Italian', searchType: 'text' });

      const [filter] = mockSearch.mock.calls[0];
      expect(filter.cuisine).toBe('Italian');
    });

    it('applies difficulty filter', async () => {
      mockSearch.mockResolvedValue(makePaginatedResult([]));

      await service.searchRecipes({ query: 'q', difficulty: 'easy', searchType: 'text' });

      const [filter] = mockSearch.mock.calls[0];
      expect(filter.difficulty).toBe('easy');
    });

    it('uses filter searchType when no query provided', async () => {
      mockSearch.mockResolvedValue(makePaginatedResult([]));

      const result = await service.searchRecipes({ cuisine: 'Spanish' });

      expect(result.searchType).toBe('filter');
    });

    it('logs the search', async () => {
      mockSearch.mockResolvedValue(makePaginatedResult([]));

      await service.searchRecipes({ query: 'test', searchType: 'text' });

      expect(mockInsertOne).toHaveBeenCalled();
    });
  });

  // ── searchRecipes (vector) ─────────────────────────────────────────────────

  describe('searchRecipes — vector mode', () => {
    it('generates an embedding and runs vector search', async () => {
      const queryEmbedding = { embedding: [0.1, 0.2], tokens: 5 };
      mockGenerateQueryEmbedding.mockResolvedValue(queryEmbedding);

      const { getRecipeCollection } = await import('@/server/models/recipe.model');
      const fakeRecipes = [makeRecipe()];
      vi.mocked(getRecipeCollection).mockResolvedValue({
        aggregate: vi.fn().mockReturnValue({
          toArray: vi.fn().mockResolvedValue(fakeRecipes),
        }),
      } as any);

      const result = await service.searchRecipes({ query: 'chicken', searchType: 'vector' });

      expect(mockGenerateQueryEmbedding).toHaveBeenCalledWith('chicken');
      expect(result.searchType).toBe('vector');
    });

    it('falls back to text search when embedding fails', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGenerateQueryEmbedding.mockRejectedValue(new Error('embed fail'));
      mockSearch.mockResolvedValue(makePaginatedResult([]));

      const result = await service.searchRecipes({ query: 'chicken', searchType: 'vector' });

      expect(mockSearch).toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  // ── searchRecipes (hybrid) ─────────────────────────────────────────────────

  describe('searchRecipes — hybrid mode', () => {
    it('combines text and vector results', async () => {
      const queryEmbedding = { embedding: [0.1], tokens: 3 };
      mockGenerateQueryEmbedding.mockResolvedValue(queryEmbedding);

      mockSearch.mockResolvedValue(makePaginatedResult([makeRecipe({ title: 'Text Result' })]));

      const { getRecipeCollection } = await import('@/server/models/recipe.model');
      vi.mocked(getRecipeCollection).mockResolvedValue({
        aggregate: vi.fn().mockReturnValue({
          toArray: vi.fn().mockResolvedValue([makeRecipe({ title: 'Vector Result' })]),
        }),
      } as any);

      const result = await service.searchRecipes({ query: 'test', searchType: 'hybrid', limit: 12 });

      expect(result.searchType).toBe('vector');
      expect(result.recipes.length).toBeGreaterThan(0);
    });

    it('falls back to text search when hybrid fails', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGenerateQueryEmbedding.mockRejectedValue(new Error('fail'));
      mockSearch.mockResolvedValue(makePaginatedResult([]));

      await service.searchRecipes({ query: 'test', searchType: 'hybrid' });

      expect(mockSearch).toHaveBeenCalled();
      spy.mockRestore();
    });
  });
});
