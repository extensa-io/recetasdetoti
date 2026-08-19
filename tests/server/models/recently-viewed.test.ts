import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockUpdateOne = vi.hoisted(() => vi.fn());
const mockFindOne = vi.hoisted(() => vi.fn());

vi.mock('@/lib/mongodb', () => ({
  getDb: vi.fn().mockResolvedValue({
    collection: vi.fn(() => ({ updateOne: mockUpdateOne, findOne: mockFindOne })),
  }),
}));

import {
  recordRecipeView,
  getRecentlyViewedIds,
  RECENTLY_VIEWED_LIMIT,
} from '@/server/models/user.model';

// ── tests ──────────────────────────────────────────────────────────────────────

describe('recordRecipeView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateOne.mockResolvedValue({ matchedCount: 1 });
  });

  const pipelineSet = () => {
    const pipeline = mockUpdateOne.mock.calls[0][1] as any[];
    return pipeline[0].$set.recentlyViewed;
  };

  it('targets the user by email', async () => {
    await recordRecipeView('cook@example.com', new ObjectId());
    expect(mockUpdateOne.mock.calls[0][0]).toEqual({ email: 'cook@example.com' });
  });

  it('prepends the recipe so the most recent view is first', async () => {
    const id = new ObjectId();
    await recordRecipeView('cook@example.com', id);
    const concat = pipelineSet().$slice[0].$concatArrays;
    expect(concat[0]).toEqual([{ recipeId: id, viewedAt: '$$NOW' }]);
  });

  it('filters out the same recipe so re-opening it does not duplicate the entry', async () => {
    const id = new ObjectId();
    await recordRecipeView('cook@example.com', id);
    const filter = pipelineSet().$slice[0].$concatArrays[1].$filter;
    expect(filter.cond).toEqual({ $ne: ['$$entry.recipeId', id] });
  });

  it('treats a missing recentlyViewed field as an empty queue', async () => {
    await recordRecipeView('cook@example.com', new ObjectId());
    const filter = pipelineSet().$slice[0].$concatArrays[1].$filter;
    expect(filter.input).toEqual({ $ifNull: ['$recentlyViewed', []] });
  });

  it('caps the queue at the limit, evicting the oldest entry', async () => {
    await recordRecipeView('cook@example.com', new ObjectId());
    expect(pipelineSet().$slice[1]).toBe(RECENTLY_VIEWED_LIMIT);
    expect(RECENTLY_VIEWED_LIMIT).toBe(10);
  });
});

describe('getRecentlyViewedIds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns ids as strings, preserving stored order', async () => {
    const a = new ObjectId();
    const b = new ObjectId();
    mockFindOne.mockResolvedValue({
      recentlyViewed: [
        { recipeId: a, viewedAt: new Date() },
        { recipeId: b, viewedAt: new Date() },
      ],
    });

    expect(await getRecentlyViewedIds('cook@example.com')).toEqual([
      a.toString(),
      b.toString(),
    ]);
  });

  it('returns an empty list for a user with no history', async () => {
    mockFindOne.mockResolvedValue({});
    expect(await getRecentlyViewedIds('cook@example.com')).toEqual([]);
  });

  it('returns an empty list when the user does not exist', async () => {
    mockFindOne.mockResolvedValue(null);
    expect(await getRecentlyViewedIds('nobody@example.com')).toEqual([]);
  });

  it('projects only recentlyViewed', async () => {
    mockFindOne.mockResolvedValue(null);
    await getRecentlyViewedIds('cook@example.com');
    expect(mockFindOne.mock.calls[0][1]).toEqual({ projection: { recentlyViewed: 1 } });
  });
});
