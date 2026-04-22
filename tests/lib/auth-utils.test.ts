import { describe, it, expect, vi, beforeEach } from 'vitest';
import { isCurrentUserAdmin, isUserAdmin, requireAdmin } from '@/lib/auth-utils';

vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/server/models/user.model', () => ({ getUserCollection: vi.fn() }));

const makeUser = (isAdmin: boolean, isApproved = true) => ({
  email: 'user@example.com',
  authorization: { isAdmin, isApproved },
});

describe('auth-utils', () => {
  let mockFindOne: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockFindOne = vi.fn();

    const userModel = await import('@/server/models/user.model');
    vi.mocked(userModel.getUserCollection).mockResolvedValue(
      { findOne: mockFindOne } as any
    );
  });

  // ── isCurrentUserAdmin ─────────────────────────────────────────────────────

  describe('isCurrentUserAdmin', () => {
    it('returns true for an admin user', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'admin@x.com' } } as any);
      mockFindOne.mockResolvedValue(makeUser(true));

      expect(await isCurrentUserAdmin()).toBe(true);
    });

    it('returns false for a non-admin user', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'u@x.com' } } as any);
      mockFindOne.mockResolvedValue(makeUser(false));

      expect(await isCurrentUserAdmin()).toBe(false);
    });

    it('returns false when there is no session', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(null);

      expect(await isCurrentUserAdmin()).toBe(false);
      expect(mockFindOne).not.toHaveBeenCalled();
    });

    it('returns false when session has no user object', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({} as any);

      expect(await isCurrentUserAdmin()).toBe(false);
    });

    it('returns false when user has no email', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { name: 'No Email' } } as any);

      expect(await isCurrentUserAdmin()).toBe(false);
    });

    it('returns false when user is not found in the database', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'ghost@x.com' } } as any);
      mockFindOne.mockResolvedValue(null);

      expect(await isCurrentUserAdmin()).toBe(false);
    });

    it('returns false when user has no authorization field', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'u@x.com' } } as any);
      mockFindOne.mockResolvedValue({ email: 'u@x.com' });

      expect(await isCurrentUserAdmin()).toBe(false);
    });

    it('returns true even when the admin is not approved', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'a@x.com' } } as any);
      mockFindOne.mockResolvedValue(makeUser(true, false));

      expect(await isCurrentUserAdmin()).toBe(true);
    });

    it('returns false and logs when the db throws', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'u@x.com' } } as any);
      mockFindOne.mockRejectedValue(new Error('DB down'));

      expect(await isCurrentUserAdmin()).toBe(false);
      expect(spy).toHaveBeenCalledWith('Error checking admin status:', expect.any(Error));
      spy.mockRestore();
    });

    it('returns false and logs when auth() throws', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockRejectedValue(new Error('Auth service down'));

      expect(await isCurrentUserAdmin()).toBe(false);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  // ── isUserAdmin ────────────────────────────────────────────────────────────

  describe('isUserAdmin', () => {
    it('returns true for an admin email', async () => {
      mockFindOne.mockResolvedValue(makeUser(true));
      expect(await isUserAdmin('admin@x.com')).toBe(true);
      expect(mockFindOne).toHaveBeenCalledWith({ email: 'admin@x.com' });
    });

    it('returns false for a non-admin email', async () => {
      mockFindOne.mockResolvedValue(makeUser(false));
      expect(await isUserAdmin('user@x.com')).toBe(false);
    });

    it('returns false when user is not found', async () => {
      mockFindOne.mockResolvedValue(null);
      expect(await isUserAdmin('nobody@x.com')).toBe(false);
    });

    it('returns false when authorization is missing', async () => {
      mockFindOne.mockResolvedValue({ email: 'u@x.com' });
      expect(await isUserAdmin('u@x.com')).toBe(false);
    });

    it('handles an empty email string', async () => {
      mockFindOne.mockResolvedValue(null);
      expect(await isUserAdmin('')).toBe(false);
      expect(mockFindOne).toHaveBeenCalledWith({ email: '' });
    });

    it('handles special characters in email', async () => {
      const email = 'user+tag@example.co.uk';
      mockFindOne.mockResolvedValue(makeUser(true));
      expect(await isUserAdmin(email)).toBe(true);
    });

    it('returns false and logs when the db throws', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockFindOne.mockRejectedValue(new Error('Connection timeout'));

      expect(await isUserAdmin('u@x.com')).toBe(false);
      expect(spy).toHaveBeenCalledWith('Error checking admin status:', expect.any(Error));
      spy.mockRestore();
    });
  });

  // ── requireAdmin ───────────────────────────────────────────────────────────

  describe('requireAdmin', () => {
    it('resolves for an admin user', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'admin@x.com' } } as any);
      mockFindOne.mockResolvedValue(makeUser(true));

      await expect(requireAdmin()).resolves.toBeUndefined();
    });

    it('throws for a non-admin user', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'u@x.com' } } as any);
      mockFindOne.mockResolvedValue(makeUser(false));

      await expect(requireAdmin()).rejects.toThrow('Admin access required');
    });

    it('throws when there is no session', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(null);

      await expect(requireAdmin()).rejects.toThrow('Admin access required');
    });

    it('throws when the user is not found', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'ghost@x.com' } } as any);
      mockFindOne.mockResolvedValue(null);

      await expect(requireAdmin()).rejects.toThrow('Admin access required');
    });

    it('throws when authorization.isAdmin is false', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'u@x.com' } } as any);
      mockFindOne.mockResolvedValue(makeUser(false));

      await expect(requireAdmin()).rejects.toThrow('Admin access required');
    });

    it('throws on db error (after logging)', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'u@x.com' } } as any);
      mockFindOne.mockRejectedValue(new Error('DB error'));

      await expect(requireAdmin()).rejects.toThrow('Admin access required');
      spy.mockRestore();
    });
  });

  // ── Integration ────────────────────────────────────────────────────────────

  describe('concurrent calls', () => {
    it('handles concurrent isCurrentUserAdmin calls', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ user: { email: 'a@x.com' } } as any);
      mockFindOne.mockResolvedValue(makeUser(true));

      const results = await Promise.all([
        isCurrentUserAdmin(),
        isCurrentUserAdmin(),
        isCurrentUserAdmin(),
      ]);
      expect(results).toEqual([true, true, true]);
    });

    it('handles mixed isUserAdmin calls', async () => {
      mockFindOne
        .mockResolvedValueOnce(makeUser(true))
        .mockResolvedValueOnce(makeUser(false));

      const [isAdmin, isNot] = await Promise.all([
        isUserAdmin('admin@x.com'),
        isUserAdmin('user@x.com'),
      ]);
      expect(isAdmin).toBe(true);
      expect(isNot).toBe(false);
    });
  });
});
