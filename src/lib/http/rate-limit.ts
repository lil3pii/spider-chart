// Fixed-window in-memory rate limiter. Per process: it resets on restart and is not shared between instances
// (limitation L-07). Pure apart from the injectable clock, so it can be unit tested.
export type LimitResult = { allowed: boolean; retryAfterSeconds: number };

export function createRateLimiter(now: () => number = Date.now) {
  const windows = new Map<string, { start: number; count: number }>();

  return {
    check(key: string, limit: number, windowMs: number): LimitResult {
      const time = now();
      if (windows.size > 10_000) {
        for (const [k, w] of windows) if (time - w.start >= windowMs) windows.delete(k);
      }
      const current = windows.get(key);
      if (!current || time - current.start >= windowMs) {
        windows.set(key, { start: time, count: 1 });
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (current.count < limit) {
        current.count += 1;
        return { allowed: true, retryAfterSeconds: 0 };
      }
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.start + windowMs - time) / 1000)) };
    },
    reset(): void {
      windows.clear();
    },
  };
}

export const rateLimiter = createRateLimiter();
