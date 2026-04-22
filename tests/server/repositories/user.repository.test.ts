import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';
import { UserRepository } from '@/server/repositories/user.repository';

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
    updateMany: vi.fn().mockResolvedValue({ matchedCount: 0, modifiedCount: 0 }),
    _cursor: cursor,
  };
}

vi.mock('@/server/models/user.model', () => ({
  getUserCollection: vi.fn(),
}));

describe('UserRepository', () => {
  let col: ReturnType<typeof makeCollection>;
  let repo: UserRepository;

  beforeEach(async () => {
    vi.clearAllMocks();
    col = makeCollection();

    const { getUserCollection } = await import('@/server/models/user.model');
    vi.mocked(getUserCollection).mockResolvedValue(col as any);

    repo = new UserRepository();
  });

  // ── findByEmail ────────────────────────────────────────────────────────────

  describe('findByEmail', () => {
    it('queries by lowercased email', async () => {
      const user = { _id: new ObjectId(), email: 'admin@x.com' };
      col.findOne.mockResolvedValue(user);

      const result = await repo.findByEmail('Admin@X.COM');

      expect(col.findOne).toHaveBeenCalledWith({ email: 'admin@x.com' });
      expect(result).toEqual(user);
    });

    it('returns null when not found', async () => {
      col.findOne.mockResolvedValue(null);
      expect(await repo.findByEmail('missing@x.com')).toBeNull();
    });
  });

  // ── findOrCreateByEmail ────────────────────────────────────────────────────

  describe('findOrCreateByEmail', () => {
    it('returns existing user without creating', async () => {
      const existing = { _id: new ObjectId(), email: 'user@x.com' };
      col.findOne.mockResolvedValue(existing);

      const result = await repo.findOrCreateByEmail('User@X.com', { name: 'Test' });

      expect(result).toEqual(existing);
      expect(col.insertOne).not.toHaveBeenCalled();
    });

    it('creates user when not found', async () => {
      const id = new ObjectId();
      col.findOne.mockResolvedValue(null);
      col.insertOne.mockResolvedValue({ insertedId: id });

      const result = await repo.findOrCreateByEmail('new@x.com', { name: 'New' });

      expect(col.insertOne).toHaveBeenCalled();
      expect(result._id).toEqual(id);
    });

    it('stores email in lowercase when creating', async () => {
      col.findOne.mockResolvedValue(null);
      col.insertOne.mockResolvedValue({ insertedId: new ObjectId() });

      await repo.findOrCreateByEmail('NEW@X.COM', { name: 'N' });

      const inserted = col.insertOne.mock.calls[0][0];
      expect(inserted.email).toBe('new@x.com');
    });
  });

  // ── updateLastLogin ────────────────────────────────────────────────────────

  describe('updateLastLogin', () => {
    it('sets lastLoginAt to a Date', async () => {
      const id = new ObjectId();
      col.findOneAndUpdate.mockResolvedValue({ _id: id, email: 'u@x.com' });

      await repo.updateLastLogin(id.toString());

      expect(col.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: id },
        expect.objectContaining({
          $set: expect.objectContaining({ lastLoginAt: expect.any(Date) }),
        }),
        { returnDocument: 'after' }
      );
    });
  });

  // ── getUserPreferences ─────────────────────────────────────────────────────

  describe('getUserPreferences', () => {
    it('returns preferences when user exists', async () => {
      const prefs = { cuisine: ['Italian'], dietaryRestrictions: [] };
      col.findOne.mockResolvedValue({ preferences: prefs });

      const result = await repo.getUserPreferences(new ObjectId().toString());

      expect(result).toEqual(prefs);
    });

    it('returns null when user not found', async () => {
      col.findOne.mockResolvedValue(null);
      expect(await repo.getUserPreferences(new ObjectId().toString())).toBeNull();
    });
  });

  // ── updatePreferences ──────────────────────────────────────────────────────

  describe('updatePreferences', () => {
    it('updates preferences field', async () => {
      const id = new ObjectId();
      const prefs = { cuisine: ['Mexican'] };
      col.findOneAndUpdate.mockResolvedValue({ _id: id, preferences: prefs, email: 'u@x.com' });

      await repo.updatePreferences(id.toString(), prefs);

      expect(col.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: id },
        expect.objectContaining({ $set: expect.objectContaining({ preferences: prefs }) }),
        { returnDocument: 'after' }
      );
    });
  });

  // ── getUserStats ───────────────────────────────────────────────────────────

  describe('getUserStats', () => {
    it('returns counts for all list fields', async () => {
      const id = new ObjectId();
      col.findOne.mockResolvedValue({
        _id: id,
        savedRecipes: [new ObjectId(), new ObjectId()],
        favoriteRecipes: [new ObjectId()],
        recentlyViewed: [{ recipeId: new ObjectId(), viewedAt: new Date() }],
        mealPlans: [],
      });

      const stats = await repo.getUserStats(id.toString());

      expect(stats.savedRecipesCount).toBe(2);
      expect(stats.favoriteRecipesCount).toBe(1);
      expect(stats.recentlyViewedCount).toBe(1);
      expect(stats.mealPlansCount).toBe(0);
    });

    it('returns null when user not found', async () => {
      col.findOne.mockResolvedValue(null);
      expect(await repo.getUserStats(new ObjectId().toString())).toBeNull();
    });

    it('returns zero counts when lists are absent', async () => {
      col.findOne.mockResolvedValue({ _id: new ObjectId() });
      const stats = await repo.getUserStats(new ObjectId().toString());
      expect(stats.savedRecipesCount).toBe(0);
    });
  });

  // ── getUserActivity ────────────────────────────────────────────────────────

  describe('getUserActivity', () => {
    it('filters recentlyViewed and mealPlans by date window', async () => {
      const now = new Date();
      const yesterday = new Date(now.getTime() - 86400000);
      const lastMonth = new Date(now.getTime() - 32 * 86400000);

      col.findOne.mockResolvedValue({
        _id: new ObjectId(),
        recentlyViewed: [
          { recipeId: new ObjectId(), viewedAt: yesterday },
          { recipeId: new ObjectId(), viewedAt: lastMonth },
        ],
        mealPlans: [
          { date: yesterday, recipes: [] },
        ],
      });

      const activity = await repo.getUserActivity(new ObjectId().toString(), 30);

      expect(activity.recentViews).toBe(1);
      expect(activity.recentMealPlans).toBe(1);
      expect(activity.period).toBe('30 days');
    });

    it('returns null when user not found', async () => {
      col.findOne.mockResolvedValue(null);
      expect(await repo.getUserActivity(new ObjectId().toString())).toBeNull();
    });
  });

  // ── searchUsers ────────────────────────────────────────────────────────────

  describe('searchUsers', () => {
    it('searches by name and email regex', async () => {
      col._cursor.toArray.mockResolvedValue([]);

      await repo.searchUsers('alice', 5);

      expect(col.find).toHaveBeenCalledWith(
        expect.objectContaining({
          $or: expect.arrayContaining([
            { name: { $regex: 'alice', $options: 'i' } },
            { email: { $regex: 'alice', $options: 'i' } },
          ]),
        }),
        expect.objectContaining({ limit: 5 })
      );
    });
  });

  // ── getActiveUsers ─────────────────────────────────────────────────────────

  describe('getActiveUsers', () => {
    it('filters users active within the given number of days', async () => {
      col._cursor.toArray.mockResolvedValue([]);

      await repo.getActiveUsers(7);

      const [filter] = col.find.mock.calls[0];
      expect(filter.$or).toHaveLength(2);
    });
  });

  // ── getUserDietaryInfo ─────────────────────────────────────────────────────

  describe('getUserDietaryInfo', () => {
    it('returns dietary info', async () => {
      col.findOne.mockResolvedValue({
        preferences: {
          dietaryRestrictions: ['vegan'],
          allergies: ['nuts'],
          cuisine: ['Indian'],
        },
      });

      const info = await repo.getUserDietaryInfo(new ObjectId().toString());

      expect(info.dietaryRestrictions).toEqual(['vegan']);
      expect(info.allergies).toEqual(['nuts']);
      expect(info.preferredCuisines).toEqual(['Indian']);
    });

    it('returns empty arrays when user not found', async () => {
      col.findOne.mockResolvedValue(null);

      const info = await repo.getUserDietaryInfo(new ObjectId().toString());

      expect(info.dietaryRestrictions).toEqual([]);
      expect(info.allergies).toEqual([]);
      expect(info.preferredCuisines).toEqual([]);
    });
  });

  // ── getUsersByPreferences ──────────────────────────────────────────────────

  describe('getUsersByPreferences', () => {
    it('builds filter with cuisine and dietary restrictions', async () => {
      col._cursor.toArray.mockResolvedValue([]);

      await repo.getUsersByPreferences({
        cuisine: ['Italian'],
        dietaryRestrictions: ['vegan'],
        skillLevel: 'beginner',
      });

      const [filter] = col.find.mock.calls[0];
      expect(filter['preferences.cuisine']?.$in).toEqual(['Italian']);
      expect(filter['preferences.dietaryRestrictions']?.$in).toEqual(['vegan']);
      expect(filter['preferences.skillLevel']).toBe('beginner');
    });

    it('returns all users when no preferences given', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      await repo.getUsersByPreferences({});
      expect(col.find).toHaveBeenCalledWith({}, expect.anything());
    });
  });

  // ── bulkUpdatePreferences ──────────────────────────────────────────────────

  describe('bulkUpdatePreferences', () => {
    it('calls updateMany with the given user ids', async () => {
      const ids = [new ObjectId(), new ObjectId()];
      col.updateMany.mockResolvedValue({ matchedCount: 2, modifiedCount: 2 });

      await repo.bulkUpdatePreferences(ids, { cuisine: ['Spanish'] });

      expect(col.updateMany).toHaveBeenCalledWith(
        { _id: { $in: ids } },
        expect.objectContaining({
          $set: expect.objectContaining({ preferences: { cuisine: ['Spanish'] } }),
        })
      );
    });
  });

  // ── deleteUserData ─────────────────────────────────────────────────────────

  describe('deleteUserData', () => {
    it('anonymises the user and returns true', async () => {
      const id = new ObjectId();
      col.findOneAndUpdate.mockResolvedValue({ _id: id });

      const result = await repo.deleteUserData(id.toString());

      expect(result).toBe(true);
      const [, update] = col.findOneAndUpdate.mock.calls[0];
      expect(update.$set.name).toBe('Deleted User');
      expect(update.$set.email).toContain('deleted_');
    });

    it('returns false when user not found', async () => {
      col.findOneAndUpdate.mockResolvedValue(null);
      expect(await repo.deleteUserData(new ObjectId().toString())).toBe(false);
    });
  });
});
