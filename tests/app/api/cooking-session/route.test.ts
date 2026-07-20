import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockAuth = vi.hoisted(() => vi.fn());
const mockRecipeFindOne = vi.hoisted(() => vi.fn());
const mockUserFindOne = vi.hoisted(() => vi.fn());
const mockSessionToArray = vi.hoisted(() => vi.fn());
const mockSessionAggregate = vi.hoisted(() =>
  vi.fn(() => ({ toArray: mockSessionToArray }))
);
const mockSessionUpdateOne = vi.hoisted(() => vi.fn());
const mockSessionDeleteOne = vi.hoisted(() => vi.fn());
const mockSessionDeleteMany = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/server/models/recipe.model', () => ({
  getRecipeCollection: vi.fn().mockResolvedValue({ findOne: mockRecipeFindOne }),
}));
vi.mock('@/server/models/user.model', () => ({
  getUserCollection: vi.fn().mockResolvedValue({ findOne: mockUserFindOne }),
}));
vi.mock('@/server/models/cooking-session.model', () => ({
  getCookingSessionCollection: vi.fn().mockResolvedValue({
    aggregate: mockSessionAggregate,
    updateOne: mockSessionUpdateOne,
    deleteOne: mockSessionDeleteOne,
    deleteMany: mockSessionDeleteMany,
  }),
}));

import { GET, POST, DELETE } from '@/app/api/cooking-session/route';

// ── helpers ────────────────────────────────────────────────────────────────────

const fakeSession = { user: { id: '1', email: 'test@example.com' } };
const fakeUser = { _id: 'user1', email: 'test@example.com' };
const fakeRecipe = { _id: 'recipe1', slug: 'pasta_al_pomodoro' };

const postRequest = (body: unknown) =>
  new NextRequest('http://localhost/api/cooking-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const deleteRequest = (slug?: string) => {
  const url = new URL('http://localhost/api/cooking-session');
  if (slug) url.searchParams.set('slug', slug);
  return new NextRequest(url, { method: 'DELETE' });
};

// ── tests ──────────────────────────────────────────────────────────────────────

describe('GET /api/cooking-session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSessionToArray.mockResolvedValue([]);
  });

  it('returns 401 when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns 404 when the user is not found', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockUserFindOne.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(404);
  });

  it('returns the session recipes sorted by the aggregation', async () => {
    const sessionRecipes = [
      { recipeId: 'recipe1', slug: 'pasta', title: 'Pasta', startedAt: '2026-07-20' },
    ];
    mockAuth.mockResolvedValue(fakeSession);
    mockUserFindOne.mockResolvedValue(fakeUser);
    mockSessionToArray.mockResolvedValue(sessionRecipes);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toEqual(sessionRecipes);
    // scoped to the current user and ordered most-recent-first
    const pipeline = mockSessionAggregate.mock.calls[0][0] as any[];
    expect(pipeline[0]).toEqual({ $match: { userId: 'user1' } });
    expect(pipeline[1]).toEqual({ $sort: { startedAt: -1 } });
  });
});

describe('POST /api/cooking-session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(postRequest({ slug: 'pasta' }));
    expect(res.status).toBe(401);
  });

  it('returns 400 when slug is missing', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    const res = await POST(postRequest({}));
    expect(res.status).toBe(400);
  });

  it('returns 404 when the recipe does not exist', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockRecipeFindOne.mockResolvedValue(null);
    const res = await POST(postRequest({ slug: 'nope' }));
    expect(res.status).toBe(404);
  });

  it('upserts the session entry and preserves startedAt on re-add', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockRecipeFindOne.mockResolvedValue(fakeRecipe);
    mockUserFindOne.mockResolvedValue(fakeUser);
    mockSessionUpdateOne.mockResolvedValue({ upsertedCount: 1 });

    const res = await POST(postRequest({ slug: fakeRecipe.slug }));
    expect(res.status).toBe(200);

    const [filter, update, options] = mockSessionUpdateOne.mock.calls[0];
    expect(filter).toEqual({ userId: 'user1', recipeId: 'recipe1' });
    expect(update.$setOnInsert).toMatchObject({ userId: 'user1', recipeId: 'recipe1' });
    expect(update.$setOnInsert.startedAt).toBeInstanceOf(Date);
    expect(update.$set.updatedAt).toBeInstanceOf(Date);
    expect(options).toEqual({ upsert: true });
  });
});

describe('DELETE /api/cooking-session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    const res = await DELETE(deleteRequest('pasta'));
    expect(res.status).toBe(401);
  });

  it('removes a single recipe when slug is provided', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockUserFindOne.mockResolvedValue(fakeUser);
    mockRecipeFindOne.mockResolvedValue(fakeRecipe);
    mockSessionDeleteOne.mockResolvedValue({ deletedCount: 1 });

    const res = await DELETE(deleteRequest(fakeRecipe.slug));
    expect(res.status).toBe(200);
    expect(mockSessionDeleteOne).toHaveBeenCalledWith({
      userId: 'user1',
      recipeId: 'recipe1',
    });
    expect(mockSessionDeleteMany).not.toHaveBeenCalled();
  });

  it('clears the whole session when no slug is provided', async () => {
    mockAuth.mockResolvedValue(fakeSession);
    mockUserFindOne.mockResolvedValue(fakeUser);
    mockSessionDeleteMany.mockResolvedValue({ deletedCount: 3 });

    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(200);
    expect(mockSessionDeleteMany).toHaveBeenCalledWith({ userId: 'user1' });
    expect(mockSessionDeleteOne).not.toHaveBeenCalled();
  });
});
