import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.hoisted(() => vi.fn());
const mockSuggestRecipes = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/server/models/recipe.model', () => ({
  suggestRecipes: mockSuggestRecipes,
}));

import { GET } from '@/app/api/search/suggest/route';

const makeRequest = (params: Record<string, string> = {}) => {
  const url = new URL('http://localhost/api/search/suggest');
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new NextRequest(url);
};

const session = {
  user: { id: 'u1', email: 'a@b.com', authorization: { isApproved: true, isAdmin: false } },
};

const suggestions = [
  { _id: '1', slug: 'pargo_rojo', title: 'Pargo Rojo', cuisine: 'Puerto Rican' },
];

describe('GET /api/search/suggest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(session);
    mockSuggestRecipes.mockResolvedValue(suggestions);
  });

  it('requires an approved session', async () => {
    mockAuth.mockResolvedValue(null);

    const res = await GET(makeRequest({ q: 'par' }));

    expect(res.status).toBe(401);
    expect(mockSuggestRecipes).not.toHaveBeenCalled();
  });

  it('returns suggestions for a prefix', async () => {
    const res = await GET(makeRequest({ q: 'par' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.suggestions).toEqual(suggestions);
    expect(mockSuggestRecipes).toHaveBeenCalledWith('par', 8);
  });

  it('caps the limit', async () => {
    await GET(makeRequest({ q: 'par', limit: '500' }));
    expect(mockSuggestRecipes).toHaveBeenCalledWith('par', 20);
  });

  it('falls back to the default limit when limit is not a number', async () => {
    await GET(makeRequest({ q: 'par', limit: 'abc' }));
    expect(mockSuggestRecipes).toHaveBeenCalledWith('par', 8);
  });

  // A dropdown must never have to render an error state mid-typing.
  it('returns an empty list instead of an error when the query fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSuggestRecipes.mockRejectedValue(new Error('index not found'));

    const res = await GET(makeRequest({ q: 'par' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.suggestions).toEqual([]);
    spy.mockRestore();
  });

  it('treats a missing q as empty rather than erroring', async () => {
    mockSuggestRecipes.mockResolvedValue([]);

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.suggestions).toEqual([]);
  });
});
