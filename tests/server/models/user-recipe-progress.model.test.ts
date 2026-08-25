import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockFindOne = vi.hoisted(() => vi.fn());
const mockFindOneAndUpdate = vi.hoisted(() => vi.fn());
const mockDeleteOne = vi.hoisted(() => vi.fn());
const mockCollection = vi.hoisted(() => vi.fn());

vi.mock('@/lib/mongodb', () => ({
  getDb: vi.fn().mockResolvedValue({
    collection: mockCollection,
  }),
}));

import {
  findProgress,
  upsertProgress,
  deleteProgress,
} from '@/server/models/user-recipe-progress.model';

// ── fixtures ───────────────────────────────────────────────────────────────────

const USER_ID = new ObjectId();
const RECIPE_ID = new ObjectId();

const progressDoc = {
  _id: new ObjectId(),
  userId: USER_ID,
  recipeId: RECIPE_ID,
  checkedIngredients: [0, 2],
  checkedSteps: [1],
};

beforeEach(() => {
  vi.clearAllMocks();
  mockCollection.mockReturnValue({
    findOne: mockFindOne,
    findOneAndUpdate: mockFindOneAndUpdate,
    deleteOne: mockDeleteOne,
  });
  mockFindOne.mockResolvedValue(null);
  mockFindOneAndUpdate.mockResolvedValue(progressDoc);
  mockDeleteOne.mockResolvedValue({ deletedCount: 1 });
});

// ── tests ──────────────────────────────────────────────────────────────────────

describe('findProgress', () => {
  it('reads the user_recipe_progress collection', async () => {
    await findProgress(USER_ID, RECIPE_ID);
    expect(mockCollection).toHaveBeenCalledWith('user_recipe_progress');
  });

  it('scopes the query to the user and recipe', async () => {
    await findProgress(USER_ID, RECIPE_ID);
    expect(mockFindOne).toHaveBeenCalledWith({ userId: USER_ID, recipeId: RECIPE_ID });
  });

  // Route handlers carry the session user id as a string, so both id forms have
  // to reach the same document.
  it('accepts string ids and queries with ObjectIds', async () => {
    await findProgress(USER_ID.toString(), RECIPE_ID.toString());
    const [filter] = mockFindOne.mock.calls[0];
    expect(filter.userId).toBeInstanceOf(ObjectId);
    expect(filter.userId.toString()).toBe(USER_ID.toString());
    expect(filter.recipeId.toString()).toBe(RECIPE_ID.toString());
  });

  it('returns null when there is no progress yet', async () => {
    expect(await findProgress(USER_ID, RECIPE_ID)).toBeNull();
  });

  it('returns the stored document', async () => {
    mockFindOne.mockResolvedValue(progressDoc);
    expect(await findProgress(USER_ID, RECIPE_ID)).toEqual(progressDoc);
  });
});

describe('upsertProgress', () => {
  it('upserts and returns the document after the write', async () => {
    const result = await upsertProgress(USER_ID, RECIPE_ID, [0, 2], [1]);

    const [filter, update, options] = mockFindOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ userId: USER_ID, recipeId: RECIPE_ID });
    expect(options).toEqual({ upsert: true, returnDocument: 'after' });
    expect(result).toEqual(progressDoc);
  });

  // The client owns the whole checkbox state and resends it on every toggle, so
  // the arrays must be replaced. Merging them would make unchecking impossible.
  it('replaces the arrays rather than merging them', async () => {
    await upsertProgress(USER_ID, RECIPE_ID, [3], []);

    const [, update] = mockFindOneAndUpdate.mock.calls[0];
    expect(update.$set.checkedIngredients).toEqual([3]);
    expect(update.$set.checkedSteps).toEqual([]);
    expect(update.$push).toBeUndefined();
    expect(update.$addToSet).toBeUndefined();
  });

  it('stamps updatedAt on every write and createdAt only on insert', async () => {
    await upsertProgress(USER_ID, RECIPE_ID, [], []);

    const [, update] = mockFindOneAndUpdate.mock.calls[0];
    expect(update.$set.updatedAt).toBeInstanceOf(Date);
    expect(update.$setOnInsert.createdAt).toBeInstanceOf(Date);
    expect(update.$setOnInsert.userId).toEqual(USER_ID);
    expect(update.$setOnInsert.recipeId).toEqual(RECIPE_ID);
    expect(update.$set.createdAt).toBeUndefined();
  });

  it('throws when the upsert returns nothing', async () => {
    mockFindOneAndUpdate.mockResolvedValue(null);
    await expect(upsertProgress(USER_ID, RECIPE_ID, [], [])).rejects.toThrow(
      'Failed to upsert user recipe progress'
    );
  });
});

describe('deleteProgress', () => {
  it('deletes only this user\'s progress for this recipe', async () => {
    await deleteProgress(USER_ID, RECIPE_ID);
    expect(mockDeleteOne).toHaveBeenCalledWith({ userId: USER_ID, recipeId: RECIPE_ID });
  });

  it('reports true when a record was removed', async () => {
    expect(await deleteProgress(USER_ID, RECIPE_ID)).toBe(true);
  });

  it('reports false when there was nothing to remove', async () => {
    mockDeleteOne.mockResolvedValue({ deletedCount: 0 });
    expect(await deleteProgress(USER_ID, RECIPE_ID)).toBe(false);
  });
});
