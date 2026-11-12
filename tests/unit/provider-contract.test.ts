import { describe, expect, it } from "vitest";
import { adapterChatResultSchema, providerErrorCodeSchema } from "@/contracts/providers";
import { PROVIDER_ERROR_CODES, CONNECTION_ERROR_CODES, AdapterError } from "@/lib/ai/errors";

describe("provider contracts", () => {
  it("keeps the connection-level error enum equal to the DB subset of the adapter taxonomy (D-77)", () => {
    expect([...providerErrorCodeSchema.options].sort()).toEqual([...CONNECTION_ERROR_CODES].sort());
    expect([...PROVIDER_ERROR_CODES]).toEqual(expect.arrayContaining([...providerErrorCodeSchema.options]));
  });
  it("exposes AdapterError from the contract module", async () => {
    const mod = await import("@/contracts/providers");
    expect(mod.AdapterError).toBe(AdapterError);
  });
  it("accepts a normalized chat result with cost and rejects extra keys", () => {
    const base = { text: "hi", usage: { inputTokens: 1, outputTokens: 2, costUsd: 0.001 }, durationMs: 5, providerRequestId: null };
    expect(adapterChatResultSchema.safeParse(base).success).toBe(true);
    expect(adapterChatResultSchema.safeParse({ ...base, apiKey: "x" }).success).toBe(false);
    expect(adapterChatResultSchema.safeParse({ ...base, usage: { inputTokens: null, outputTokens: null, costUsd: null } }).success).toBe(true);
  });
});
