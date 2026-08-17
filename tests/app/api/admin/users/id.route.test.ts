import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockAuth = vi.hoisted(() => vi.fn());
const mockGetUserCollection = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/server/models/user.model', () => ({
  getUserCollection: mockGetUserCollection,
}));

import { PATCH } from '@/app/api/admin/users/[id]/route';

// ── helpers ────────────────────────────────────────────────────────────────────

const adminId = new ObjectId();
const targetId = new ObjectId();

const adminSession = {
  user: {
    id: adminId.toString(),
    email: 'admin@example.com',
    authorization: { isApproved: true, isAdmin: true },
  },
};

const makeRequest = (body: unknown) =>
  new NextRequest('http://localhost/api/admin/users/x', {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

const context = (id: string) => ({ params: Promise.resolve({ id }) });

const mockCollection = (target: unknown, updated?: unknown) => {
  const findOneAndUpdate = vi.fn().mockResolvedValue(updated ?? null);
  mockGetUserCollection.mockResolvedValue({
    findOne: vi.fn().mockResolvedValue(target),
    findOneAndUpdate,
  });
  return findOneAndUpdate;
};

// ── tests ──────────────────────────────────────────────────────────────────────

describe('PATCH /api/admin/users/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(adminSession);
  });

  it('returns 403 for a non-admin', async () => {
    mockAuth.mockResolvedValue({
      user: { id: '1', email: 'u@example.com', authorization: { isApproved: true, isAdmin: false } },
    });
    const res = await PATCH(makeRequest({ isApproved: true }), context(targetId.toString()));
    expect(res.status).toBe(403);
  });

  it('returns 400 for an invalid object id', async () => {
    const res = await PATCH(makeRequest({ isApproved: true }), context('not-an-id'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid user id');
  });

  it('returns 400 when isApproved is not a boolean', async () => {
    const res = await PATCH(makeRequest({ isApproved: 'yes' }), context(targetId.toString()));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('isApproved must be a boolean');
  });

  it('returns 404 when the target user does not exist', async () => {
    mockCollection(null);
    const res = await PATCH(makeRequest({ isApproved: true }), context(targetId.toString()));
    expect(res.status).toBe(404);
  });

  it('approves a pending user and stamps approvedBy/approvedAt', async () => {
    const findOneAndUpdate = mockCollection(
      { _id: targetId, email: 'newbie@example.com' },
      {
        _id: targetId,
        email: 'newbie@example.com',
        authorization: { isApproved: true, isAdmin: false },
      }
    );

    const res = await PATCH(makeRequest({ isApproved: true }), context(targetId.toString()));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.isApproved).toBe(true);

    const update = findOneAndUpdate.mock.calls[0][1].$set.authorization;
    expect(update.isApproved).toBe(true);
    expect(update.isAdmin).toBe(false);
    expect(update.approvedAt).toBeInstanceOf(Date);
    expect(update.approvedBy.toString()).toBe(adminId.toString());
  });

  it('preserves the existing admin flag when approving', async () => {
    const findOneAndUpdate = mockCollection(
      { _id: targetId, email: 'other@example.com', authorization: { isApproved: false, isAdmin: true } },
      { _id: targetId, email: 'other@example.com', authorization: { isApproved: true, isAdmin: true } }
    );

    await PATCH(makeRequest({ isApproved: true }), context(targetId.toString()));
    expect(findOneAndUpdate.mock.calls[0][1].$set.authorization.isAdmin).toBe(true);
  });

  it('revokes approval for a non-admin user', async () => {
    const findOneAndUpdate = mockCollection(
      { _id: targetId, email: 'newbie@example.com', authorization: { isApproved: true, isAdmin: false } },
      { _id: targetId, email: 'newbie@example.com', authorization: { isApproved: false, isAdmin: false } }
    );

    const res = await PATCH(makeRequest({ isApproved: false }), context(targetId.toString()));
    expect(res.status).toBe(200);

    const update = findOneAndUpdate.mock.calls[0][1].$set.authorization;
    expect(update.isApproved).toBe(false);
    expect(update.approvedAt).toBeUndefined();
  });

  it('refuses to let an admin revoke their own approval', async () => {
    const findOneAndUpdate = mockCollection({ _id: adminId, email: 'admin@example.com' });
    const res = await PATCH(makeRequest({ isApproved: false }), context(adminId.toString()));

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('You cannot revoke your own approval');
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('refuses to revoke approval for another admin', async () => {
    const findOneAndUpdate = mockCollection({
      _id: targetId,
      email: 'other-admin@example.com',
      authorization: { isApproved: true, isAdmin: true },
    });

    const res = await PATCH(makeRequest({ isApproved: false }), context(targetId.toString()));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Cannot revoke approval for an admin account');
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('returns 400 for a malformed JSON body', async () => {
    const request = new NextRequest('http://localhost/api/admin/users/x', {
      method: 'PATCH',
      body: 'not json',
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(request, context(targetId.toString()));
    expect(res.status).toBe(400);
  });
});
