'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { useSession } from 'next-auth/react';

export interface SessionRecipe {
  recipeId: string;
  slug: string;
  title: string;
  cuisine?: string;
  difficulty?: string;
  startedAt: string;
}

interface CookingSessionContextValue {
  sessions: SessionRecipe[];
  loading: boolean;
  isInSession: (slug: string) => boolean;
  startCooking: (slug: string) => Promise<void>;
  stopCooking: (slug: string) => Promise<void>;
  clearAll: () => Promise<void>;
  refresh: () => Promise<void>;
}

const CookingSessionContext = createContext<CookingSessionContextValue | null>(
  null
);

export function useCookingSession() {
  const ctx = useContext(CookingSessionContext);
  if (!ctx) {
    throw new Error(
      'useCookingSession must be used within a CookingSessionProvider'
    );
  }
  return ctx;
}

export function CookingSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { status } = useSession();
  const [sessions, setSessions] = useState<SessionRecipe[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (status !== 'authenticated') {
      setSessions([]);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/cooking-session');
      const data = await response.json();
      if (data.success) {
        setSessions(data.data);
      }
    } catch (err) {
      console.error('Error loading cooking session:', err);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const startCooking = useCallback(
    async (slug: string) => {
      try {
        const response = await fetch('/api/cooking-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug }),
        });
        if (response.ok) {
          await refresh();
        }
      } catch (err) {
        console.error('Error starting cooking session:', err);
      }
    },
    [refresh]
  );

  const stopCooking = useCallback(
    async (slug: string) => {
      // Optimistically drop the chip; refetch to reconcile on failure.
      setSessions((prev) => prev.filter((s) => s.slug !== slug));
      try {
        const response = await fetch(
          `/api/cooking-session?slug=${encodeURIComponent(slug)}`,
          { method: 'DELETE' }
        );
        if (!response.ok) {
          await refresh();
        }
      } catch (err) {
        console.error('Error removing from cooking session:', err);
        await refresh();
      }
    },
    [refresh]
  );

  const clearAll = useCallback(async () => {
    setSessions([]);
    try {
      const response = await fetch('/api/cooking-session', {
        method: 'DELETE',
      });
      if (!response.ok) {
        await refresh();
      }
    } catch (err) {
      console.error('Error clearing cooking session:', err);
      await refresh();
    }
  }, [refresh]);

  const isInSession = useCallback(
    (slug: string) => sessions.some((s) => s.slug === slug),
    [sessions]
  );

  return (
    <CookingSessionContext.Provider
      value={{
        sessions,
        loading,
        isInSession,
        startCooking,
        stopCooking,
        clearAll,
        refresh,
      }}
    >
      {children}
    </CookingSessionContext.Provider>
  );
}
