// Simple per-user rate limiter for the SB24 auth/report endpoints.
//
// Serverless note: per-instance memory only. It still stops accidental
// hammering and duplicate submissions; provider rate limits will be fully
// enforced once verified (client.ts TODO).

const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkRate(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSec: 0 };
  }
  if (bucket.count >= limit) {
    return { ok: false, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count += 1;
  return { ok: true, retryAfterSec: 0 };
}

/**
 * Provider login lockout guard: the partner portal locks an account that logs
 * in too often ("Your user try to login many time!"). Auth attempts to the
 * SAME external account are spaced out — subsequent attempts within the guard
 * window are refused locally instead of poking the provider deeper.
 */
const lastLoginAttemptAt = new Map<string, number>();
export function checkProviderLoginGuard(agentUsername: string): {
  ok: boolean; waitSec: number;
} {
  const MIN_SPACING_MS = 30_000; // >=30s between two attempts on the same account
  const now = Date.now();
  const last = lastLoginAttemptAt.get(agentUsername) ?? 0;
  if (now - last < MIN_SPACING_MS) {
    return { ok: false, waitSec: Math.ceil((MIN_SPACING_MS - (now - last)) / 1000) };
  }
  lastLoginAttemptAt.set(agentUsername, now);
  return { ok: true, waitSec: 0 };
}

/** Opportunistic trim so the map cannot grow unbounded. */
export function trimRateBuckets() {
  const now = Date.now();
  for (const [k, v] of buckets) {
    if (v.resetAt <= now) buckets.delete(k);
  }
}
