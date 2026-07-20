/**
 * Lightweight in-memory rate limiter (fixed-window counter).
 *
 * Note: on serverless platforms (Vercel) this is per-instance, so it is a
 * best-effort guard against abuse/denial-of-wallet rather than a global limit.
 * For a hard global limit, back this with Redis/Upstash. It intentionally has
 * no external dependencies.
 */

interface Window {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Window>();

// Opportunistic cleanup so the map does not grow unbounded.
function sweep(now: number) {
  if (buckets.size < 5000) return;
  for (const [key, win] of buckets) {
    if (win.resetAt <= now) buckets.delete(key);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

/**
 * Record a hit for `key` and report whether it is within `limit` per
 * `windowMs`. Call once per request.
 */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  sweep(now);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: limit - 1, resetAt };
  }

  existing.count += 1;
  const allowed = existing.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}
