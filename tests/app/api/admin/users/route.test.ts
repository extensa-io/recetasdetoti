import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockAuth = vi.hoisted(() => vi.fn());
const mockGetUserCollection = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/server/models/user.model', () => ({
  getUserCollection: mockGetUserCollection,
}));

import { GET } from '@/app/api/admin/users/route';

// ── helpers ────────────────────────────────────────────────────────────────────

const adminId = new ObjectId();
const adminSession = {
  user: {
    id: adminId.toString(),
    email: 'admin@example.com',
    authorization: { isApproved: true, isAdmin: true },
  },
};
const approvedSession = {
  user: {
    id: new ObjectId().toString(),
    email: 'user@example.com',
    authorization: { isApproved: true, isAdmin: false },
  },
};

const mockFind = (docs: unknown[]) => {
  mockGetUserCollection.mockResolvedValue({
    find: vi.fn(() => ({ toArray: vi.fn().mockResolvedValue(docs) })),
  });
};

// ── tests ──────────────────────────────────────────────────────────────────────

describe('GET /api/admin/users', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns 403 for an approved non-admin', async () => {
    mockAuth.mockResolvedValue(approvedSession);
    const res = await GET();
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Admin access required');
  });

  it('lists all users newest first and treats legacy pending accounts as accessible', async () => {
    mockAuth.mockResolvedValue(adminSession);
    mockFind([
      {
        _id: adminId,
        email: 'admin@example.com',
        name: 'Admin',
        authorization: { isApproved: true, isAdmin: true },
        createdAt: new Date('2026-01-01'),
      },
      {
        _id: new ObjectId(),
        email: 'newbie@example.com',
        createdAt: new Date('2026-08-01'),
      },
    ]);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(2);
    expect(body.data[0].email).toBe('newbie@example.com');
    expect(body.data[0].isApproved).toBe(true);
    expect(body.data[1].isApproved).toBe(true);
  });

  it('flags the calling admin as isSelf and treats legacy users as accessible', async () => {
    mockAuth.mockResolvedValue(adminSession);
    mockFind([
      { _id: adminId, email: 'admin@example.com', authorization: { isApproved: true, isAdmin: true } },
      { _id: new ObjectId(), email: 'newbie@example.com' },
    ]);

    const res = await GET();
    const body = await res.json();

    const self = body.data.find((u: { email: string }) => u.email === 'admin@example.com');
    const newbie = body.data.find((u: { email: string }) => u.email === 'newbie@example.com');
    expect(self.isSelf).toBe(true);
    expect(self.isAdmin).toBe(true);
    expect(newbie.isSelf).toBe(false);
    expect(newbie.isApproved).toBe(true);
  });

  it('returns 500 when the query throws', async () => {
    mockAuth.mockResolvedValue(adminSession);
    mockGetUserCollection.mockRejectedValue(new Error('db down'));
    const res = await GET();
    expect(res.status).toBe(500);
  });
});
