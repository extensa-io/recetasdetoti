import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSession, getCurrentUser, requireAuth } from '@/lib/auth';

// Mock the auth module
vi.mock('@/auth', () => ({
  auth: vi.fn(),
}));

describe('auth utilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getSession', () => {
    it('should return session when auth succeeds', async () => {
      const mockSession = {
        user: {
          id: 'user123',
          email: 'test@example.com',
          name: 'Test User',
        },
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const session = await getSession();
      expect(session).toEqual(mockSession);
      expect(auth).toHaveBeenCalledOnce();
    });

    it('should return null when no session exists', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(null);

      const session = await getSession();
      expect(session).toBeNull();
    });

    it('should handle auth errors gracefully', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockRejectedValue(new Error('Auth service unavailable'));

      await expect(getSession()).rejects.toThrow('Auth service unavailable');
    });

    it('should return undefined session when auth returns undefined', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(undefined as any);

      const session = await getSession();
      expect(session).toBeUndefined();
    });
  });

  describe('getCurrentUser', () => {
    it('should return user when session exists', async () => {
      const mockUser = {
        id: 'user123',
        email: 'test@example.com',
        name: 'Test User',
      };

      const mockSession = {
        user: mockUser,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const user = await getCurrentUser();
      expect(user).toEqual(mockUser);
    });

    it('should return undefined when no session exists', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(null);

      const user = await getCurrentUser();
      expect(user).toBeUndefined();
    });

    it('should return undefined when session exists but has no user', async () => {
      const mockSession = {
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const user = await getCurrentUser();
      expect(user).toBeUndefined();
    });

    it('should handle admin users correctly', async () => {
      const mockUser = {
        id: 'admin123',
        email: 'admin@example.com',
        name: 'Admin User',
        authorization: {
          isAdmin: true,
          isApproved: true,
        },
      };

      const mockSession = {
        user: mockUser,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const user = await getCurrentUser();
      expect(user).toEqual(mockUser);
      expect((user as any).authorization.isAdmin).toBe(true);
    });

    it('should handle unapproved users', async () => {
      const mockUser = {
        id: 'pending123',
        email: 'pending@example.com',
        name: 'Pending User',
        authorization: {
          isAdmin: false,
          isApproved: false,
        },
      };

      const mockSession = {
        user: mockUser,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const user = await getCurrentUser();
      expect(user).toEqual(mockUser);
      expect((user as any).authorization.isApproved).toBe(false);
    });
  });

  describe('requireAuth', () => {
    it('should return user when authenticated', async () => {
      const mockUser = {
        id: 'user123',
        email: 'test@example.com',
        name: 'Test User',
      };

      const mockSession = {
        user: mockUser,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const user = await requireAuth();
      expect(user).toEqual(mockUser);
    });

    it('should throw error when no session exists', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(null);

      await expect(requireAuth()).rejects.toThrow('Unauthorized');
    });

    it('should throw error when session exists but has no user', async () => {
      const mockSession = {
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      await expect(requireAuth()).rejects.toThrow('Unauthorized');
    });

    it('should throw error when session.user is null', async () => {
      const mockSession = {
        user: null,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      await expect(requireAuth()).rejects.toThrow('Unauthorized');
    });

    it('should throw error when session.user is undefined', async () => {
      const mockSession = {
        user: undefined,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      await expect(requireAuth()).rejects.toThrow('Unauthorized');
    });

    it('should not throw for admin users', async () => {
      const mockUser = {
        id: 'admin123',
        email: 'admin@example.com',
        name: 'Admin User',
        authorization: {
          isAdmin: true,
          isApproved: true,
        },
      };

      const mockSession = {
        user: mockUser,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const user = await requireAuth();
      expect(user).toEqual(mockUser);
    });

    it('should not throw for unapproved users (auth check only)', async () => {
      // requireAuth only checks if user is authenticated, not if approved
      const mockUser = {
        id: 'pending123',
        email: 'pending@example.com',
        name: 'Pending User',
        authorization: {
          isAdmin: false,
          isApproved: false,
        },
      };

      const mockSession = {
        user: mockUser,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const user = await requireAuth();
      expect(user).toEqual(mockUser);
    });

    it('should handle user with minimal data', async () => {
      const mockUser = {
        email: 'minimal@example.com',
      };

      const mockSession = {
        user: mockUser,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const user = await requireAuth();
      expect(user).toEqual(mockUser);
    });
  });

  describe('Error handling and edge cases', () => {
    it('should handle concurrent auth calls correctly', async () => {
      const mockUser = {
        id: 'user123',
        email: 'test@example.com',
        name: 'Test User',
      };

      const mockSession = {
        user: mockUser,
        expires: '2024-12-31',
      };

      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue(mockSession as any);

      const [user1, user2, user3] = await Promise.all([
        getCurrentUser(),
        getCurrentUser(),
        getCurrentUser(),
      ]);

      expect(user1).toEqual(mockUser);
      expect(user2).toEqual(mockUser);
      expect(user3).toEqual(mockUser);
      expect(auth).toHaveBeenCalledTimes(3);
    });

    it('should handle auth timeout scenarios', async () => {
      const { auth } = await import('@/auth');

      // Simulate a timeout
      vi.mocked(auth).mockImplementation(() =>
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Request timeout')), 100)
        )
      );

      await expect(getSession()).rejects.toThrow('Request timeout');
    });

    it('should handle malformed session data', async () => {
      const { auth } = await import('@/auth');
      vi.mocked(auth).mockResolvedValue({ malformed: 'data' } as any);

      const session = await getSession();
      expect(session).toEqual({ malformed: 'data' });

      const user = await getCurrentUser();
      expect(user).toBeUndefined();
    });
  });
});