import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/lib/http/rate-limit";

describe("rate limiter", () => {
  it("allows up to the limit per window, then blocks with a retry hint", () => {
    let t = 1_000_000;
    const limiter = createRateLimiter(() => t);
    for (let i = 0; i < 3; i++) expect(limiter.check("k", 3, 60_000).allowed).toBe(true);
    const blocked = limiter.check("k", 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);
    t += 30_000;
    expect(limiter.check("k", 3, 60_000).retryAfterSeconds).toBe(30);
  });
  it("starts a new window after it expires", () => {
    let t = 0;
    const limiter = createRateLimiter(() => t);
    limiter.check("k", 1, 1000);
    expect(limiter.check("k", 1, 1000).allowed).toBe(false);
    t = 1000;
    expect(limiter.check("k", 1, 1000).allowed).toBe(true);
  });
  it("keeps keys independent and can be reset", () => {
    const limiter = createRateLimiter(() => 0);
    limiter.check("a", 1, 1000);
    expect(limiter.check("a", 1, 1000).allowed).toBe(false);
    expect(limiter.check("b", 1, 1000).allowed).toBe(true);
    limiter.reset();
    expect(limiter.check("a", 1, 1000).allowed).toBe(true);
  });
});
