import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockAuth = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: mockAuth }));

import { PATCH } from '@/app/api/admin/users/[id]/route';

const adminSession = {
  user: {
    id: '507f1f77bcf86cd799439011',
    email: 'admin@example.com',
    authorization: { isApproved: true, isAdmin: true },
  },
};

const userSession = {
  user: {
    id: '507f1f77bcf86cd799439012',
    email: 'user@example.com',
    authorization: { isApproved: true, isAdmin: false },
  },
};

describe('PATCH /api/admin/users/[id]', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 403 for a non-admin', async () => {
    mockAuth.mockResolvedValue(userSession);
    const response = await PATCH();
    expect(response.status).toBe(403);
  });

  it('retires the approval action for admins', async () => {
    mockAuth.mockResolvedValue(adminSession);
    const response = await PATCH();
    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({
      success: false,
      error: 'User approval is no longer required.',
    });
  });
});
