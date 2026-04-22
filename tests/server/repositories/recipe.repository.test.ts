import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';
import { RecipeRepository } from '@/server/repositories/recipe.repository';

// ── collection mock factory ────────────────────────────────────────────────────

function makeCollection() {
  const toArray = vi.fn().mockResolvedValue([]);
  const cursor = { toArray };

  return {
    findOne: vi.fn().mockResolvedValue(null),
    find: vi.fn().mockReturnValue(cursor),
    insertOne: vi.fn().mockResolvedValue({ insertedId: new ObjectId() }),
    findOneAndUpdate: vi.fn().mockResolvedValue(null),
    deleteOne: vi.fn().mockResolvedValue({ deletedCount: 0 }),
    countDocuments: vi.fn().mockResolvedValue(0),
    aggregate: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) }),
    distinct: vi.fn().mockResolvedValue([]),
    _cursor: cursor,
  };
}

vi.mock('@/server/models/recipe.model', () => ({
  getRecipeCollection: vi.fn(),
}));

describe('RecipeRepository', () => {
  let col: ReturnType<typeof makeCollection>;
  let repo: RecipeRepository;

  beforeEach(async () => {
    vi.clearAllMocks();
    col = makeCollection();

    const { getRecipeCollection } = await import('@/server/models/recipe.model');
    vi.mocked(getRecipeCollection).mockResolvedValue(col as any);

    repo = new RecipeRepository();
  });

  // ── search (overridden to exclude embedding.vector) ────────────────────────

  describe('search', () => {
    it('excludes embedding.vector projection by default', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(0);

      await repo.search({});

      expect(col.find).toHaveBeenCalledWith(
        {},
        expect.objectContaining({
          projection: expect.objectContaining({ 'embedding.vector': 0 }),
        })
      );
    });
  });

  // ── findByTitle ────────────────────────────────────────────────────────────

  describe('findByTitle', () => {
    it('returns matching recipe', async () => {
      const recipe = { _id: new ObjectId(), title: 'Paella', slug: 'paella', content: '' };
      col.findOne.mockResolvedValue(recipe);

      expect(await repo.findByTitle('Paella')).toEqual(recipe);
      expect(col.findOne).toHaveBeenCalledWith({ title: 'Paella' });
    });

    it('returns null when not found', async () => {
      col.findOne.mockResolvedValue(null);
      expect(await repo.findByTitle('Unknown')).toBeNull();
    });
  });

  // ── findByCuisine ──────────────────────────────────────────────────────────

  describe('findByCuisine', () => {
    it('queries by cuisine and sorts by rating', async () => {
      const recipe = { _id: new ObjectId(), title: 'T', slug: 's', content: '', cuisine: 'Spanish' };
      col._cursor.toArray.mockResolvedValue([recipe]);

      const result = await repo.findByCuisine('Spanish', 5);

      expect(col.find).toHaveBeenCalledWith(
        { cuisine: 'Spanish' },
        expect.objectContaining({ sort: { rating: -1, createdAt: -1 }, limit: 5 })
      );
      expect(result).toEqual([recipe]);
    });
  });

  // ── findByDifficulty ──────────────────────────────────────────────────────

  describe('findByDifficulty', () => {
    it('queries by difficulty and sorts by rating desc', async () => {
      col._cursor.toArray.mockResolvedValue([]);

      await repo.findByDifficulty('easy', 3);

      expect(col.find).toHaveBeenCalledWith(
        { difficulty: 'easy' },
        expect.objectContaining({ sort: { rating: -1 }, limit: 3 })
      );
    });
  });

  // ── searchByText ───────────────────────────────────────────────────────────

  describe('searchByText', () => {
    it('uses $text search filter', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(0);

      await repo.searchByText('chicken');

      expect(col.find).toHaveBeenCalledWith(
        { $text: { $search: 'chicken' } },
        expect.anything()
      );
    });
  });

  // ── getPopular ─────────────────────────────────────────────────────────────

  describe('getPopular', () => {
    it('sorts by rating and reviewCount descending', async () => {
      col._cursor.toArray.mockResolvedValue([]);

      await repo.getPopular(5);

      expect(col.find).toHaveBeenCalledWith(
        {},
        expect.objectContaining({ sort: { rating: -1, reviewCount: -1 }, limit: 5 })
      );
    });
  });

  // ── getRecent ─────────────────────────────────────────────────────────────

  describe('getRecent', () => {
    it('sorts by createdAt descending', async () => {
      col._cursor.toArray.mockResolvedValue([]);

      await repo.getRecent(4);

      expect(col.find).toHaveBeenCalledWith(
        {},
        expect.objectContaining({ sort: { createdAt: -1 }, limit: 4 })
      );
    });
  });

  // ── getTrending ───────────────────────────────────────────────────────────

  describe('getTrending', () => {
    it('filters by createdAt >= 30 days ago and rating >= 4', async () => {
      col._cursor.toArray.mockResolvedValue([]);

      await repo.getTrending(6);

      const [filter] = col.find.mock.calls[0];
      expect(filter.rating).toEqual({ $gte: 4.0 });
      expect(filter.createdAt.$gte).toBeInstanceOf(Date);
    });
  });

  // ── getByAuthor ───────────────────────────────────────────────────────────

  describe('getByAuthor', () => {
    it('filters by author ObjectId', async () => {
      const authorId = new ObjectId();
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(0);

      await repo.getByAuthor(authorId.toString());

      const [filter] = col.find.mock.calls[0];
      expect(filter.createdBy?.toString()).toBe(authorId.toString());
    });

    it('accepts ObjectId directly', async () => {
      const authorId = new ObjectId();
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(0);

      await repo.getByAuthor(authorId);

      const [filter] = col.find.mock.calls[0];
      expect(filter.createdBy?.toString()).toBe(authorId.toString());
    });
  });

  // ── updateRating ──────────────────────────────────────────────────────────

  describe('updateRating', () => {
    it('updates rating and reviewCount', async () => {
      const id = new ObjectId();
      col.findOneAndUpdate.mockResolvedValue({ _id: id, rating: 4.5, reviewCount: 10, title: 'T', slug: 's', content: '' });

      const result = await repo.updateRating(id.toString(), 4.5, 10);

      expect(col.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: id },
        expect.objectContaining({ $set: expect.objectContaining({ rating: 4.5, reviewCount: 10 }) }),
        { returnDocument: 'after' }
      );
      expect(result?.rating).toBe(4.5);
    });
  });

  // ── incrementViewCount ────────────────────────────────────────────────────

  describe('incrementViewCount', () => {
    it('increments viewCount', async () => {
      const id = new ObjectId();
      col.findOneAndUpdate.mockResolvedValue({ _id: id, title: 'T', slug: 's', content: '' });

      await repo.incrementViewCount(id.toString());

      expect(col.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: id },
        { $inc: { viewCount: 1 } },
        { returnDocument: 'after' }
      );
    });

    it('returns null when recipe not found', async () => {
      col.findOneAndUpdate.mockResolvedValue(null);
      expect(await repo.incrementViewCount(new ObjectId().toString())).toBeNull();
    });
  });

  // ── getSimilarByCuisine ────────────────────────────────────────────────────

  describe('getSimilarByCuisine', () => {
    it('excludes the source recipe and filters by cuisine', async () => {
      const id = new ObjectId();
      col._cursor.toArray.mockResolvedValue([]);

      await repo.getSimilarByCuisine(id.toString(), 'Italian', 4);

      const [filter, options] = col.find.mock.calls[0];
      expect(filter._id?.$ne?.toString()).toBe(id.toString());
      expect(filter.cuisine).toBe('Italian');
      expect(options.limit).toBe(4);
    });
  });

  // ── getRandomRecipes ──────────────────────────────────────────────────────

  describe('getRandomRecipes', () => {
    it('uses $sample aggregation', async () => {
      const aggToArray = vi.fn().mockResolvedValue([]);
      col.aggregate.mockReturnValue({ toArray: aggToArray });

      await repo.getRandomRecipes(3);

      expect(col.aggregate).toHaveBeenCalledWith(
        expect.arrayContaining([{ $sample: { size: 3 } }])
      );
    });
  });

  // ── getCuisineStats ────────────────────────────────────────────────────────

  describe('getCuisineStats', () => {
    it('aggregates cuisine stats', async () => {
      const stats = [{ _id: 'Italian', count: 5, avgRating: 4.2 }];
      col.aggregate.mockReturnValue({ toArray: vi.fn().mockResolvedValue(stats) });

      const result = await repo.getCuisineStats();

      expect(result).toEqual(stats);
      expect(col.aggregate).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ $group: expect.anything() })])
      );
    });
  });

  // ── getDifficultyStats ─────────────────────────────────────────────────────

  describe('getDifficultyStats', () => {
    it('aggregates difficulty stats', async () => {
      const stats = [{ _id: 'easy', count: 10 }];
      col.aggregate.mockReturnValue({ toArray: vi.fn().mockResolvedValue(stats) });

      const result = await repo.getDifficultyStats();

      expect(result).toEqual(stats);
    });
  });
});
