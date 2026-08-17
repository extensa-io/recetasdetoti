import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockGetRecipeByTitle    = vi.hoisted(() => vi.fn());
const mockCreateRecipe        = vi.hoisted(() => vi.fn());
const mockGetTotalCount       = vi.hoisted(() => vi.fn());
const mockGetImportedCount    = vi.hoisted(() => vi.fn());
const mockGetStatsByCuisine   = vi.hoisted(() => vi.fn());
const mockGetStatsByDifficulty = vi.hoisted(() => vi.fn());

const mockGenerateRecipeEmbedding = vi.hoisted(() => vi.fn());
const mockGetModel                = vi.hoisted(() => vi.fn().mockReturnValue('voyage-4-large'));

vi.mock('@/server/services/recipe.service', () => ({
  RecipeService: vi.fn(function () {
    return {
      getRecipeByTitle:    mockGetRecipeByTitle,
      createRecipe:        mockCreateRecipe,
      getTotalCount:       mockGetTotalCount,
      getImportedCount:    mockGetImportedCount,
      getStatsByCuisine:   mockGetStatsByCuisine,
      getStatsByDifficulty: mockGetStatsByDifficulty,
    };
  }),
}));

vi.mock('@/server/services/embedding.service', () => ({
  EmbeddingService: vi.fn(function () {
    return {
      generateRecipeEmbedding: mockGenerateRecipeEmbedding,
      getModel:                mockGetModel,
    };
  }),
}));

vi.mock('@/lib/slug', () => ({
  generateSlug: vi.fn().mockImplementation((title: string) =>
    title.toLowerCase().replace(/\s+/g, '-')
  ),
}));

vi.mock('@/lib/bilingual', () => ({
  BILINGUAL_LANGUAGES: new Set(['it', 'fr', 'pt']),
  generateBilingualData: vi.fn().mockResolvedValue(null),
  detectLanguageFromContent: vi.fn().mockReturnValue('en'),
}));

import { ImportService } from '@/server/services/import.service';

// ── helpers ────────────────────────────────────────────────────────────────────

const makeRecipe = (title: string, content: string) => ({
  title,
  content,
  filename: `${title.toLowerCase()}.md`,
});

const DEFAULT_EMBEDDING = {
  embedding: [0.1, 0.2, 0.3],
  tokens: 100,
};

// ── tests ──────────────────────────────────────────────────────────────────────

describe('ImportService', () => {
  let service: ImportService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ImportService();

    mockGetRecipeByTitle.mockResolvedValue(null);
    mockCreateRecipe.mockResolvedValue({ title: 'test' });
    mockGenerateRecipeEmbedding.mockResolvedValue(DEFAULT_EMBEDDING);
    mockGetModel.mockReturnValue('voyage-4-large');
  });

  // ── importMarkdownRecipes ──────────────────────────────────────────────────

  describe('importMarkdownRecipes', () => {
    it('imports a new recipe successfully', async () => {
      const results = await service.importMarkdownRecipes([
        makeRecipe('Chicken Soup', 'A warm soup with chicken and vegetables.'),
      ]);

      expect(results.imported).toBe(1);
      expect(results.skipped).toBe(0);
      expect(results.errors).toHaveLength(0);
    });

    it('skips a recipe that already exists', async () => {
      mockGetRecipeByTitle.mockResolvedValue({ title: 'Chicken Soup' });

      const results = await service.importMarkdownRecipes([
        makeRecipe('Chicken Soup', 'content'),
      ]);

      expect(results.skipped).toBe(1);
      expect(results.imported).toBe(0);
      expect(mockCreateRecipe).not.toHaveBeenCalled();
    });

    it('records errors when createRecipe fails', async () => {
      mockCreateRecipe.mockRejectedValue(new Error('DB error'));

      const results = await service.importMarkdownRecipes([
        makeRecipe('Bad Recipe', 'content'),
      ]);

      expect(results.errors).toHaveLength(1);
      expect(results.errors[0].error).toBe('DB error');
      expect(results.imported).toBe(0);
    });

    it('continues processing after one failure', async () => {
      mockCreateRecipe
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValueOnce({ title: 'ok' });

      const results = await service.importMarkdownRecipes([
        makeRecipe('Bad', 'content'),
        makeRecipe('Good', 'content'),
      ]);

      expect(results.errors).toHaveLength(1);
      expect(results.imported).toBe(1);
    });

    it('creates recipe with embedding when embedding generation succeeds', async () => {
      await service.importMarkdownRecipes([
        makeRecipe('Pasta', 'Italian pasta dish.'),
      ]);

      const [recipeData] = mockCreateRecipe.mock.calls[0];
      expect(recipeData.embedding).toBeDefined();
      expect(recipeData.embedding.vector).toEqual([0.1, 0.2, 0.3]);
      expect(recipeData.embedding.model).toBe('voyage-4-large');
    });

    it('still imports when embedding generation fails', async () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockGenerateRecipeEmbedding.mockRejectedValue(new Error('API down'));

      const results = await service.importMarkdownRecipes([
        makeRecipe('Soup', 'Simple soup.'),
      ]);

      expect(results.imported).toBe(1);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('passes source = "markdown_import" to createRecipe', async () => {
      await service.importMarkdownRecipes([makeRecipe('Test', 'content')]);

      const [data] = mockCreateRecipe.mock.calls[0];
      expect(data.source).toBe('markdown_import');
    });

    it('handles an empty recipes array', async () => {
      const results = await service.importMarkdownRecipes([]);
      expect(results.imported).toBe(0);
      expect(results.skipped).toBe(0);
      expect(results.errors).toHaveLength(0);
    });
  });

  // ── metadata extraction (cuisine) ──────────────────────────────────────────

  describe('parseRecipeMetadata — cuisine', () => {
    const importAndGetData = async (title: string, content: string) => {
      await service.importMarkdownRecipes([makeRecipe(title, content)]);
      return mockCreateRecipe.mock.calls[0][0];
    };

    it('detects Italian cuisine from keywords', async () => {
      const data = await importAndGetData('Carbonara Pasta', 'classic Italian pasta dish');
      expect(data.cuisine).toBe('italian');
    });

    it('detects Mexican cuisine', async () => {
      const data = await importAndGetData('Street Tacos', 'authentic mexican tacos');
      expect(data.cuisine).toBe('mexican');
    });

    it('detects Spanish cuisine', async () => {
      const data = await importAndGetData('Paella', 'traditional spanish rice paella');
      expect(data.cuisine).toBe('spanish');
    });

    it('detects Latin cuisine', async () => {
      const data = await importAndGetData('Feijoada', 'traditional brazilian feijoada');
      expect(data.cuisine).toBe('latin');
    });

    it('sets no cuisine when no keywords match', async () => {
      const data = await importAndGetData('Mystery Dish', 'a mystery dish with unknown origin');
      expect(data.cuisine).toBeUndefined();
    });
  });

  // ── metadata extraction (difficulty) ──────────────────────────────────────

  describe('parseRecipeMetadata — difficulty', () => {
    const importAndGetData = async (title: string, content: string) => {
      await service.importMarkdownRecipes([makeRecipe(title, content)]);
      return mockCreateRecipe.mock.calls[0][0];
    };

    it('detects easy difficulty', async () => {
      const data = await importAndGetData('Quick Salad', 'easy simple quick meal');
      expect(data.difficulty).toBe('easy');
    });

    it('detects hard difficulty', async () => {
      const data = await importAndGetData('Sourdough Bread', 'advanced 24-hour ferment professional');
      expect(data.difficulty).toBe('hard');
    });

    it('detects medium difficulty', async () => {
      const data = await importAndGetData('Risotto', 'moderate intermediate recipe');
      expect(data.difficulty).toBe('medium');
    });
  });

  // ── metadata extraction (category) ────────────────────────────────────────

  describe('parseRecipeMetadata — category', () => {
    const importAndGetData = async (title: string, content: string) => {
      await service.importMarkdownRecipes([makeRecipe(title, content)]);
      return mockCreateRecipe.mock.calls[0][0];
    };

    it('sets category to dessert for dessert keywords', async () => {
      const data = await importAndGetData('Chocolate Cake', 'chocolate cake dessert sweet');
      expect(data.category).toEqual(['dessert']);
    });

    it('sets category to appetizer', async () => {
      const data = await importAndGetData('Bruschetta', 'classic appetizer starter');
      expect(data.category).toEqual(['appetizer']);
    });

    it('sets category to main course for meat', async () => {
      const data = await importAndGetData('Steak Dinner', 'beef dinner main entree');
      expect(data.category).toEqual(['main course']);
    });

    it('sets category to main course for seafood', async () => {
      const data = await importAndGetData('Grilled Salmon', 'grilled salmon seafood dish');
      expect(data.category).toEqual(['main course']);
    });

    it('sets category to soup & salad for soup keywords', async () => {
      const data = await importAndGetData('Tomato Soup', 'warm tomato soup broth');
      expect(data.category).toEqual(['soup & salad']);
    });

    it('sets category to soup & salad for salad keywords', async () => {
      const data = await importAndGetData('Caesar Salad', 'crispy caesar salad');
      expect(data.category).toEqual(['soup & salad']);
    });

    it('sets category to beverage for drink keywords', async () => {
      const data = await importAndGetData('Mojito', 'refreshing mojito cocktail drink');
      expect(data.category).toEqual(['beverage']);
    });

    it('sets no category when no keywords match', async () => {
      const data = await importAndGetData('Plain Rice', 'cooked white rice');
      expect(data.category).toBeUndefined();
    });
  });

  // ── generateSearchText ─────────────────────────────────────────────────────

  describe('generateSearchText (via import)', () => {
    it('includes title and cleaned content in searchText', async () => {
      await service.importMarkdownRecipes([
        makeRecipe('Tomato Soup', '## Ingredients\n- **tomatoes**\n- salt'),
      ]);

      const [data] = mockCreateRecipe.mock.calls[0];
      expect(data.searchText).toContain('tomato soup');
      expect(data.searchText).toContain('tomatoes');
      // markdown syntax should be stripped
      expect(data.searchText).not.toContain('##');
      expect(data.searchText).not.toContain('**');
    });
  });

  // ── getImportStats ─────────────────────────────────────────────────────────

  describe('getImportStats', () => {
    it('returns aggregated stats', async () => {
      mockGetTotalCount.mockResolvedValue(50);
      mockGetImportedCount.mockResolvedValue(30);
      mockGetStatsByCuisine.mockResolvedValue([{ _id: 'Italian', count: 10 }]);
      mockGetStatsByDifficulty.mockResolvedValue([{ _id: 'easy', count: 20 }]);

      const stats = await service.getImportStats();

      expect(stats.total).toBe(50);
      expect(stats.imported).toBe(30);
      expect(stats.byCuisine).toHaveLength(1);
      expect(stats.byDifficulty).toHaveLength(1);
    });
  });
});
