import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockFindById    = vi.hoisted(() => vi.fn());
const mockFindByEmail = vi.hoisted(() => vi.fn());
const mockCreate      = vi.hoisted(() => vi.fn());
const mockUpdate      = vi.hoisted(() => vi.fn());

vi.mock('@/server/repositories/user.repository', () => ({
  UserRepository: vi.fn(function () {
    return { findById: mockFindById, findByEmail: mockFindByEmail, create: mockCreate, update: mockUpdate };
  }),
}));
vi.mock('@/server/models/user.model', () => ({ getUserCollection: vi.fn() }));

import { UserService } from '@/server/services/user.service';

// ── helpers ────────────────────────────────────────────────────────────────────

const uid = () => new ObjectId().toString();

const makeUser = (overrides: Record<string, any> = {}) => ({
  _id: new ObjectId(),
  email: 'u@x.com',
  savedRecipes: [],
  favoriteRecipes: [],
  recentlyViewed: [],
  mealPlans: [],
  shoppingLists: [],
  ...overrides,
});

// ── tests ──────────────────────────────────────────────────────────────────────

describe('UserService', () => {
  let service: UserService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new UserService();
  });

  // ── getUserById ────────────────────────────────────────────────────────────

  describe('getUserById', () => {
    it('delegates to repository', async () => {
      const user = makeUser();
      mockFindById.mockResolvedValue(user);
      expect(await service.getUserById('abc')).toEqual(user);
      expect(mockFindById).toHaveBeenCalledWith('abc');
    });

    it('returns null when not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.getUserById('nope')).toBeNull();
    });
  });

  // ── getUserByEmail ─────────────────────────────────────────────────────────

  describe('getUserByEmail', () => {
    it('delegates to repository', async () => {
      const user = makeUser();
      mockFindByEmail.mockResolvedValue(user);
      expect(await service.getUserByEmail('u@x.com')).toEqual(user);
    });
  });

  // ── createUser ─────────────────────────────────────────────────────────────

  describe('createUser', () => {
    it('creates and returns user', async () => {
      const user = makeUser();
      mockCreate.mockResolvedValue(user);
      expect(await service.createUser({ email: 'u@x.com' })).toEqual(user);
    });
  });

  // ── updateUser ─────────────────────────────────────────────────────────────

  describe('updateUser', () => {
    it('delegates to repository update', async () => {
      const user = makeUser();
      mockUpdate.mockResolvedValue(user);
      expect(await service.updateUser(uid(), { email: 'new@x.com' })).toEqual(user);
    });
  });

  // ── updatePreferences ──────────────────────────────────────────────────────

  describe('updatePreferences', () => {
    it('calls update with preferences field', async () => {
      const prefs = { cuisine: ['Italian'] };
      mockUpdate.mockResolvedValue(makeUser({ preferences: prefs }));
      const id = uid();

      await service.updatePreferences(id, prefs);

      expect(mockUpdate).toHaveBeenCalledWith(id, { preferences: prefs });
    });
  });

  // ── addToSavedRecipes ──────────────────────────────────────────────────────

  describe('addToSavedRecipes', () => {
    it('adds recipe if not already saved', async () => {
      const userId = uid();
      const recipeId = new ObjectId().toString();
      const user = makeUser({ savedRecipes: [] });

      mockFindById.mockResolvedValue(user);
      mockUpdate.mockResolvedValue(user);

      await service.addToSavedRecipes(userId, recipeId);

      expect(mockUpdate).toHaveBeenCalledWith(
        userId,
        { $addToSet: { savedRecipes: new ObjectId(recipeId) } }
      );
    });

    it('returns existing user without updating if already saved', async () => {
      const recipeId = new ObjectId();
      const user = makeUser({ savedRecipes: [recipeId] });

      mockFindById.mockResolvedValue(user);

      const result = await service.addToSavedRecipes(uid(), recipeId.toString());

      expect(result).toEqual(user);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('returns null when user not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.addToSavedRecipes(uid(), uid())).toBeNull();
    });
  });

  // ── removeFromSavedRecipes ─────────────────────────────────────────────────

  describe('removeFromSavedRecipes', () => {
    it('calls update with $pull operator', async () => {
      const userId = uid();
      const recipeId = new ObjectId().toString();
      mockUpdate.mockResolvedValue(makeUser());

      await service.removeFromSavedRecipes(userId, recipeId);

      expect(mockUpdate).toHaveBeenCalledWith(
        userId,
        { $pull: { savedRecipes: new ObjectId(recipeId) } }
      );
    });
  });

  // ── addToFavorites ─────────────────────────────────────────────────────────

  describe('addToFavorites', () => {
    it('adds recipe if not already favorited', async () => {
      const userId = uid();
      const recipeId = new ObjectId();
      const user = makeUser({ favoriteRecipes: [] });

      mockFindById.mockResolvedValue(user);
      mockUpdate.mockResolvedValue(user);

      await service.addToFavorites(userId, recipeId.toString());

      expect(mockUpdate).toHaveBeenCalledWith(
        userId,
        { $addToSet: { favoriteRecipes: new ObjectId(recipeId) } }
      );
    });

    it('skips update when already favorited', async () => {
      const recipeId = new ObjectId();
      const user = makeUser({ favoriteRecipes: [recipeId] });
      mockFindById.mockResolvedValue(user);

      const result = await service.addToFavorites(uid(), recipeId.toString());

      expect(result).toEqual(user);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('returns null when user not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.addToFavorites(uid(), uid())).toBeNull();
    });
  });

  // ── removeFromFavorites ────────────────────────────────────────────────────

  describe('removeFromFavorites', () => {
    it('calls $pull on favoriteRecipes', async () => {
      mockUpdate.mockResolvedValue(makeUser());
      const recipeId = new ObjectId().toString();
      const userId = uid();

      await service.removeFromFavorites(userId, recipeId);

      expect(mockUpdate).toHaveBeenCalledWith(
        userId,
        { $pull: { favoriteRecipes: new ObjectId(recipeId) } }
      );
    });
  });

  // ── addToRecentlyViewed ────────────────────────────────────────────────────

  describe('addToRecentlyViewed', () => {
    it('returns null when user not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.addToRecentlyViewed(uid(), uid())).toBeNull();
    });

    it('moves existing entry to end rather than duplicating', async () => {
      const userId = uid();
      const recipeId = new ObjectId();
      const existing = { recipeId, viewedAt: new Date(Date.now() - 60000) };
      const user = makeUser({ recentlyViewed: [existing] });

      mockFindById.mockResolvedValue(user);
      mockUpdate.mockResolvedValue(user);

      await service.addToRecentlyViewed(userId, recipeId.toString());

      const [, updateData] = mockUpdate.mock.calls[0];
      expect(updateData.recentlyViewed).toHaveLength(1);
    });

    it('keeps only the last 20 entries', async () => {
      const userId = uid();
      const recipeId = new ObjectId();
      const existing = Array.from({ length: 20 }, () => ({
        recipeId: new ObjectId(),
        viewedAt: new Date(),
      }));
      const user = makeUser({ recentlyViewed: existing });

      mockFindById.mockResolvedValue(user);
      mockUpdate.mockResolvedValue(user);

      await service.addToRecentlyViewed(userId, recipeId.toString());

      const [, updateData] = mockUpdate.mock.calls[0];
      expect(updateData.recentlyViewed).toHaveLength(20);
    });
  });

  // ── getSavedRecipes ────────────────────────────────────────────────────────

  describe('getSavedRecipes', () => {
    it('returns savedRecipes array', async () => {
      const ids = [new ObjectId()];
      mockFindById.mockResolvedValue(makeUser({ savedRecipes: ids }));
      expect(await service.getSavedRecipes(uid())).toEqual(ids);
    });

    it('returns empty array when user not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.getSavedRecipes(uid())).toEqual([]);
    });
  });

  // ── getFavoriteRecipes ─────────────────────────────────────────────────────

  describe('getFavoriteRecipes', () => {
    it('returns favoriteRecipes array', async () => {
      const ids = [new ObjectId(), new ObjectId()];
      mockFindById.mockResolvedValue(makeUser({ favoriteRecipes: ids }));
      expect(await service.getFavoriteRecipes(uid())).toEqual(ids);
    });

    it('returns empty array when user has no favorites', async () => {
      mockFindById.mockResolvedValue(makeUser());
      expect(await service.getFavoriteRecipes(uid())).toEqual([]);
    });
  });

  // ── getRecentlyViewedRecipes ───────────────────────────────────────────────

  describe('getRecentlyViewedRecipes', () => {
    it('returns reversed last N entries', async () => {
      const a = { recipeId: new ObjectId(), viewedAt: new Date(1000) };
      const b = { recipeId: new ObjectId(), viewedAt: new Date(2000) };
      const c = { recipeId: new ObjectId(), viewedAt: new Date(3000) };
      mockFindById.mockResolvedValue(makeUser({ recentlyViewed: [a, b, c] }));

      const result = await service.getRecentlyViewedRecipes(uid(), 2);

      // slice(-2) = [b, c], reverse = [c, b]
      expect(result[0].viewedAt.getTime()).toBe(3000);
      expect(result[1].viewedAt.getTime()).toBe(2000);
    });

    it('returns empty array when user not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.getRecentlyViewedRecipes(uid())).toEqual([]);
    });
  });

  // ── addMealPlan ────────────────────────────────────────────────────────────

  describe('addMealPlan', () => {
    it('pushes a new meal plan with date and recipe ObjectIds', async () => {
      mockUpdate.mockResolvedValue(makeUser());
      const date = new Date();
      const recipeId = new ObjectId().toString();
      const userId = uid();

      await service.addMealPlan(userId, date, [recipeId]);

      expect(mockUpdate).toHaveBeenCalledWith(
        userId,
        { $push: { mealPlans: { date, recipes: [new ObjectId(recipeId)] } } }
      );
    });
  });

  // ── getMealPlans ───────────────────────────────────────────────────────────

  describe('getMealPlans', () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 86400000);
    const tomorrow = new Date(now.getTime() + 86400000);
    const nextWeek = new Date(now.getTime() + 7 * 86400000);

    it('returns all plans when no date range given', async () => {
      const plans = [{ date: yesterday, recipes: [] }, { date: tomorrow, recipes: [] }];
      mockFindById.mockResolvedValue(makeUser({ mealPlans: plans }));
      expect(await service.getMealPlans(uid())).toHaveLength(2);
    });

    it('filters by startDate', async () => {
      const plans = [{ date: yesterday, recipes: [] }, { date: tomorrow, recipes: [] }];
      mockFindById.mockResolvedValue(makeUser({ mealPlans: plans }));

      const result = await service.getMealPlans(uid(), now);
      expect(result).toHaveLength(1);
      expect(result[0].date).toEqual(tomorrow);
    });

    it('filters by endDate', async () => {
      const plans = [{ date: yesterday, recipes: [] }, { date: nextWeek, recipes: [] }];
      mockFindById.mockResolvedValue(makeUser({ mealPlans: plans }));

      const result = await service.getMealPlans(uid(), undefined, tomorrow);
      expect(result).toHaveLength(1);
    });

    it('returns empty array when user has no plans', async () => {
      mockFindById.mockResolvedValue(makeUser());
      expect(await service.getMealPlans(uid())).toEqual([]);
    });

    it('returns empty array when user not found', async () => {
      mockFindById.mockResolvedValue(null);
      expect(await service.getMealPlans(uid())).toEqual([]);
    });
  });

  // ── createShoppingList ─────────────────────────────────────────────────────

  describe('createShoppingList', () => {
    it('pushes a new shopping list', async () => {
      mockUpdate.mockResolvedValue(makeUser());
      const userId = uid();

      await service.createShoppingList(userId, 'Weekly', ['eggs', 'milk']);

      expect(mockUpdate).toHaveBeenCalledWith(
        userId,
        {
          $push: {
            shoppingLists: { name: 'Weekly', items: ['eggs', 'milk'], createdAt: expect.any(Date) },
          },
        }
      );
    });
  });

  // ── getShoppingLists ───────────────────────────────────────────────────────

  describe('getShoppingLists', () => {
    it('returns shopping lists', async () => {
      const lists = [{ name: 'A', items: ['x'], createdAt: new Date() }];
      mockFindById.mockResolvedValue(makeUser({ shoppingLists: lists }));
      expect(await service.getShoppingLists(uid())).toEqual(lists);
    });

    it('returns empty array when none exist', async () => {
      mockFindById.mockResolvedValue(makeUser());
      expect(await service.getShoppingLists(uid())).toEqual([]);
    });
  });

  // ── deleteShoppingList ─────────────────────────────────────────────────────

  describe('deleteShoppingList', () => {
    it('pulls the named list from shoppingLists', async () => {
      mockUpdate.mockResolvedValue(makeUser());
      const userId = uid();

      await service.deleteShoppingList(userId, 'Weekly');

      expect(mockUpdate).toHaveBeenCalledWith(
        userId,
        { $pull: { shoppingLists: { name: 'Weekly' } } }
      );
    });
  });
});
