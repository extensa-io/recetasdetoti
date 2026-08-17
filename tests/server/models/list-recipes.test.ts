import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockToArray = vi.hoisted(() => vi.fn());
const mockSort = vi.hoisted(() => vi.fn(() => ({ toArray: mockToArray })));
const mockProject = vi.hoisted(() => vi.fn(() => ({ sort: mockSort })));
const mockFind = vi.hoisted(() => vi.fn(() => ({ project: mockProject })));

vi.mock('@/lib/mongodb', () => ({
  getDb: vi.fn().mockResolvedValue({ collection: vi.fn(() => ({ find: mockFind })) }),
}));

import { listRecipes } from '@/server/models/recipe.model';

// ── tests ──────────────────────────────────────────────────────────────────────

describe('listRecipes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockToArray.mockResolvedValue([]);
  });

  it('sorts by title ascending', async () => {
    await listRecipes();
    expect(mockSort).toHaveBeenCalledWith({ title: 1 });
  });

  it('never projects content or the embedding vector', async () => {
    await listRecipes();
    const projection = mockProject.mock.calls[0][0] as Record<string, unknown>;
    expect(projection).not.toHaveProperty('content');
    expect(projection).not.toHaveProperty('embedding');
    expect(projection).not.toHaveProperty('embedding.vector');
    expect(projection).not.toHaveProperty('searchText');
  });

  it('serializes _id to a string so the result can cross to a client component', async () => {
    const id = new ObjectId();
    mockToArray.mockResolvedValue([
      { _id: id, slug: 'banana_bread', title: 'Banana Bread', cuisine: 'American' },
    ]);

    const recipes = await listRecipes();

    expect(recipes).toHaveLength(1);
    expect(recipes[0]._id).toBe(id.toString());
    expect(typeof recipes[0]._id).toBe('string');
  });

  it('maps the fields the browse list renders', async () => {
    mockToArray.mockResolvedValue([
      {
        _id: new ObjectId(),
        slug: 'pasta_al_pomodoro',
        title: 'Pasta al Pomodoro',
        difficulty: 'easy',
        cuisine: 'Italian',
        language: 'it',
      },
    ]);

    const [recipe] = await listRecipes();

    expect(recipe).toMatchObject({
      slug: 'pasta_al_pomodoro',
      title: 'Pasta al Pomodoro',
      difficulty: 'easy',
      cuisine: 'Italian',
      language: 'it',
    });
  });

  it('returns an empty array when there are no recipes', async () => {
    mockToArray.mockResolvedValue([]);
    await expect(listRecipes()).resolves.toEqual([]);
  });
});
