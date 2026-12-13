export type RateLimitResult = { ok: true } | { ok: false; retryAfterMs: number };

type RateLimitOptions = { limit: number; windowMs: number; now: () => number };

export function createRateLimiter({ limit, windowMs, now }: RateLimitOptions) {
  const runs = new Map<string, number[]>();
  return {
    take(key: string): RateLimitResult {
      const at = now();
      const recent = (runs.get(key) ?? []).filter((started) => at - started < windowMs);
      const oldest = recent[0];
      if (recent.length >= limit && oldest !== undefined) {
        runs.set(key, recent);
        return { ok: false, retryAfterMs: oldest + windowMs - at };
      }
      runs.set(key, [...recent, at]);
      return { ok: true };
    },
  };
}
