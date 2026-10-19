import { describe, expect, it } from "vitest";
import { hashRequest, requireIdempotencyKey, stableStringify } from "@/lib/http/idempotency";
import { HttpError } from "@/lib/http/errors";

describe("idempotency helpers", () => {
  it("hashes equal bodies equally whatever the key order", () => {
    expect(hashRequest({ a: 1, b: { c: [1, 2], d: null } })).toBe(hashRequest({ b: { d: null, c: [1, 2] }, a: 1 }));
  });
  it("hashes different bodies differently, including array order", () => {
    expect(hashRequest({ a: [1, 2] })).not.toBe(hashRequest({ a: [2, 1] }));
    expect(hashRequest({ a: 1 })).not.toBe(hashRequest({ a: 2 }));
  });
  it("ignores undefined properties", () => {
    expect(stableStringify({ a: 1, b: undefined })).toBe(stableStringify({ a: 1 }));
  });
  it("accepts a UUID key and rejects everything else", () => {
    const ok = new Request("http://x", { headers: { "idempotency-key": crypto.randomUUID() } });
    expect(requireIdempotencyKey(ok).length).toBe(36);
    const bad: Record<string, string>[] = [{}, { "idempotency-key": "not-a-uuid" }];
    for (const headers of bad) {
      expect(() => requireIdempotencyKey(new Request("http://x", { headers }))).toThrow(HttpError);
    }
  });
});
