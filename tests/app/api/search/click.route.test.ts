import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.hoisted(() => vi.fn());
const mockRecordSearchClick = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/server/models/search-log.model', () => ({
  recordSearchClick: mockRecordSearchClick,
}));

import { POST } from '@/app/api/search/click/route';

const SEARCH_ID = '6890a1b2c3d4e5f601234567';
const RECIPE_ID = '6890a1b2c3d4e5f607654321';
const USER_ID = '6890a1b2c3d4e5f6aaaaaaaa';

const makeRequest = (body: unknown) =>
  new NextRequest('http://localhost/api/search/click', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

const session = (id = USER_ID) => ({
  user: { id, email: 'a@b.com', authorization: { isApproved: true, isAdmin: false } },
});

describe('POST /api/search/click', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(session());
    mockRecordSearchClick.mockResolvedValue(true);
  });

  it('rejects unauthenticated callers', async () => {
    mockAuth.mockResolvedValue(null);

    const res = await POST(makeRequest({ searchId: SEARCH_ID, recipeId: RECIPE_ID, position: 1 }));

    expect(res.status).toBe(401);
    expect(mockRecordSearchClick).not.toHaveBeenCalled();
  });

  it('records the click scoped to the calling user', async () => {
    const res = await POST(makeRequest({ searchId: SEARCH_ID, recipeId: RECIPE_ID, position: 3 }));

    expect(res.status).toBe(200);
    const [searchId, click, userId] = mockRecordSearchClick.mock.calls[0];
    expect(searchId.toString()).toBe(SEARCH_ID);
    expect(click.recipeId.toString()).toBe(RECIPE_ID);
    expect(click.position).toBe(3);
    // Scoping prevents appending clicks to another user's search log.
    expect(userId.toString()).toBe(USER_ID);
  });

  it('rejects malformed ids', async () => {
    const res = await POST(makeRequest({ searchId: 'nope', recipeId: RECIPE_ID, position: 1 }));

    expect(res.status).toBe(400);
    expect(mockRecordSearchClick).not.toHaveBeenCalled();
  });

  it('rejects a non-positive position', async () => {
    for (const position of [0, -1, 1.5, 'first']) {
      mockRecordSearchClick.mockClear();
      const res = await POST(makeRequest({ searchId: SEARCH_ID, recipeId: RECIPE_ID, position }));
      expect(res.status).toBe(400);
      expect(mockRecordSearchClick).not.toHaveBeenCalled();
    }
  });

  it('rejects a malformed body without throwing', async () => {
    const res = await POST(makeRequest('not json'));
    expect(res.status).toBe(400);
  });

  it('returns 404 when the search log does not exist', async () => {
    mockRecordSearchClick.mockResolvedValue(false);

    const res = await POST(makeRequest({ searchId: SEARCH_ID, recipeId: RECIPE_ID, position: 1 }));

    expect(res.status).toBe(404);
  });

  it('omits the user scope when the session id is not an ObjectId', async () => {
    mockAuth.mockResolvedValue(session('1'));

    const res = await POST(makeRequest({ searchId: SEARCH_ID, recipeId: RECIPE_ID, position: 1 }));

    expect(res.status).toBe(200);
    expect(mockRecordSearchClick.mock.calls[0][2]).toBeUndefined();
  });
});
