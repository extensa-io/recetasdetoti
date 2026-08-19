import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockRunSearch = vi.hoisted(() => vi.fn());
const mockLogSearch = vi.hoisted(() => vi.fn());
const mockRecordSearchClick = vi.hoisted(() => vi.fn());
const mockUserFindOne = vi.hoisted(() => vi.fn());
const mockRateLimit = vi.hoisted(() => vi.fn());

vi.mock('@/server/services/search.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/services/search.service')>();
  return { ...actual, runSearch: mockRunSearch };
});
vi.mock('@/server/models/search-log.model', () => ({
  logSearch: mockLogSearch,
  recordSearchClick: mockRecordSearchClick,
}));
vi.mock('@/server/models/user.model', () => ({
  getUserCollection: vi.fn().mockResolvedValue({ findOne: mockUserFindOne }),
}));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: mockRateLimit }));

import { submitSearch } from '@/server/services/search-submit';
import { unavailable } from '@/server/services/search.service';

// ── fixtures ───────────────────────────────────────────────────────────────────

const USER_ID = new ObjectId();
const LOG_ID = new ObjectId();
const RECIPE_A = new ObjectId();
const RECIPE_B = new ObjectId();

const baseInput = {
  query: 'pargo',
  userId: USER_ID.toString(),
  userEmail: 'cook@example.com',
};

const searched = {
  results: [
    { _id: RECIPE_A, slug: 'pargo_rojo', title: 'Pargo Rojo', score: 0.9, strong: true },
    { _id: RECIPE_B, slug: 'crab_cakes', title: 'Crab Cakes', score: 0.44, strong: false },
  ],
  strong: [{ _id: RECIPE_A, slug: 'pargo_rojo', title: 'Pargo Rojo', score: 0.9, strong: true }],
  weak: [{ _id: RECIPE_B, slug: 'crab_cakes', title: 'Crab Cakes', score: 0.44, strong: false }],
  reranked: true,
  responseTime: 120,
};

// ── tests ──────────────────────────────────────────────────────────────────────

describe('submitSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockReturnValue({ allowed: true, remaining: 29, resetAt: 0 });
    mockRunSearch.mockResolvedValue(searched);
    mockLogSearch.mockResolvedValue(LOG_ID);
    mockUserFindOne.mockResolvedValue({ searchPreferences: { autoSelectTopResult: false } });
    mockRecordSearchClick.mockResolvedValue(true);
  });

  it('returns browse for a blank query without searching or logging', async () => {
    expect(await submitSearch({ ...baseInput, query: '   ' })).toEqual({ kind: 'browse' });
    expect(mockRunSearch).not.toHaveBeenCalled();
    expect(mockLogSearch).not.toHaveBeenCalled();
  });

  it('returns a results context carrying the query and the search id', async () => {
    const result = await submitSearch(baseInput);
    expect(result.kind).toBe('results');
    if (result.kind === 'results') {
      expect(result.context.get('q')).toBe('pargo');
      expect(result.context.get('s')).toBe(LOG_ID.toString());
    }
  });

  it('logs the full ranking with continuous positions', async () => {
    await submitSearch(baseInput);
    expect(mockLogSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        query: 'pargo',
        searchType: 'hybrid',
        resultsCount: 2,
        strongCount: 1,
        reranked: true,
        responseTime: 120,
        results: [
          { recipeId: RECIPE_A, slug: 'pargo_rojo', position: 1, score: 0.9, strong: true },
          { recipeId: RECIPE_B, slug: 'crab_cakes', position: 2, score: 0.44, strong: false },
        ],
      })
    );
  });

  it('logs filters only when they were used', async () => {
    await submitSearch(baseInput);
    expect(mockLogSearch.mock.calls[0][0]).not.toHaveProperty('filters');

    await submitSearch({ ...baseInput, cuisine: 'peruvian' });
    expect(mockLogSearch.mock.calls[1][0].filters).toEqual({
      cuisine: 'peruvian',
      difficulty: undefined,
    });
  });

  it('degrades logging rather than throwing when the session id is not an ObjectId', async () => {
    const result = await submitSearch({ ...baseInput, userId: '1' });
    expect(result.kind).toBe('results');
    expect(mockLogSearch.mock.calls[0][0]).not.toHaveProperty('userId');
  });

  it('rate limits per user before running the search', async () => {
    mockRateLimit.mockReturnValue({ allowed: false, remaining: 0, resetAt: 0 });
    const result = await submitSearch(baseInput);
    expect(result.kind).toBe('rate-limited');
    expect(mockRunSearch).not.toHaveBeenCalled();
    expect(mockLogSearch).not.toHaveBeenCalled();
    expect(mockRateLimit).toHaveBeenCalledWith(`search:${USER_ID.toString()}`, 30, 60 * 1000);
  });

  it('reports an unavailable search instead of throwing', async () => {
    mockRunSearch.mockRejectedValue(unavailable('index-missing'));
    const result = await submitSearch(baseInput);
    expect(result).toMatchObject({ kind: 'unavailable', code: 'index-missing' });
  });

  it('rethrows an ordinary search failure', async () => {
    mockRunSearch.mockRejectedValue(new Error('socket hang up'));
    await expect(submitSearch(baseInput)).rejects.toThrow('socket hang up');
  });

  describe('auto-select', () => {
    beforeEach(() => {
      mockUserFindOne.mockResolvedValue({ searchPreferences: { autoSelectTopResult: true } });
    });

    it('goes straight to the top result and records it as a position-1 click', async () => {
      const result = await submitSearch(baseInput);
      expect(result).toMatchObject({ kind: 'recipe', slug: 'pargo_rojo' });
      expect(mockRecordSearchClick).toHaveBeenCalledWith(
        LOG_ID,
        { recipeId: RECIPE_A, position: 1 },
        USER_ID
      );
    });

    it('carries the search context to the recipe so there is a way back', async () => {
      const result = await submitSearch(baseInput);
      if (result.kind === 'recipe') {
        expect(result.context.get('q')).toBe('pargo');
        expect(result.context.get('s')).toBe(LOG_ID.toString());
      }
    });

    it('does not fire when the reranker did not run, since everything reads strong', async () => {
      mockRunSearch.mockResolvedValue({ ...searched, reranked: false });
      const result = await submitSearch(baseInput);
      expect(result.kind).toBe('results');
      expect(mockRecordSearchClick).not.toHaveBeenCalled();
    });

    it('does not fire when there is no strong match', async () => {
      mockRunSearch.mockResolvedValue({ ...searched, strong: [] });
      expect((await submitSearch(baseInput)).kind).toBe('results');
    });

    it('does not fire when the preference is off', async () => {
      mockUserFindOne.mockResolvedValue({ searchPreferences: { autoSelectTopResult: false } });
      expect((await submitSearch(baseInput)).kind).toBe('results');
    });

    it('skips the click when logging failed, but still navigates', async () => {
      mockLogSearch.mockResolvedValue(null);
      const result = await submitSearch(baseInput);
      expect(result).toMatchObject({ kind: 'recipe', slug: 'pargo_rojo' });
      expect(mockRecordSearchClick).not.toHaveBeenCalled();
    });

    it('falls back to showing results when the preference lookup fails', async () => {
      mockUserFindOne.mockRejectedValue(new Error('connection lost'));
      expect((await submitSearch(baseInput)).kind).toBe('results');
    });
  });
});
