// Phase 9 checks: usage records and the summary respect per-user isolation, filters, and the
// actual-vs-estimated labeling. Estimates are computed at read time from the versioned price table.
import { afterAll, describe, expect, it } from "vitest";
import { call } from "./api-helpers";
import { cleanupIntegrationData, hasDatabase, signUpUser } from "./helpers";

describe.skipIf(!hasDatabase)("Phase 9 usage dashboard", () => {
  afterAll(async () => {
    await cleanupIntegrationData();
    // The price table is global (not user-scoped): remove the fixture explicitly.
    const { getDb } = await import("@/lib/db/client");
    await getDb().modelPricingRecord.deleteMany({ where: { modelId: "vendor/itest-model-a" } });
  });

  it("lists records with actual, estimated and unknown costs, isolated per user", async () => {
    const { getDb } = await import("@/lib/db/client");
    const a = await signUpUser();
    const b = await signUpUser();

    await getDb().modelPricingRecord.create({
      data: { provider: "openrouter", modelId: "vendor/itest-model-a", inputPer1M: 2, outputPer1M: 8, currency: "USD", effectiveFrom: new Date("2026-01-01T00:00:00Z"), source: "itest price fixture v1" },
    });
    await getDb().apiUsageRecord.createMany({
      data: [
        // Provider-reported cost: stays "actual" exactly as stored.
        { userId: a.userId, provider: "openrouter", modelId: "vendor/itest-model-a", operation: "conversation", success: true, inputTokens: 100, outputTokens: 50, durationMs: 400, cost: 0.0123, costBasis: "actual", currency: "USD" },
        // No reported cost but a price row exists: estimated at read time (2*1000/1M + 8*500/1M = 0.006).
        { userId: a.userId, provider: "openrouter", modelId: "vendor/itest-model-a", operation: "repair", success: true, inputTokens: 1000, outputTokens: 500, durationMs: 250, cost: null, costBasis: "none", currency: null },
        // No reported cost and no price row: stays unknown.
        { userId: a.userId, provider: "openai", modelId: "vendor/itest-model-b", operation: "conversation", success: false, inputTokens: 10, outputTokens: null, durationMs: 90, cost: null, costBasis: "none", currency: null, errorClass: "KEY_INVALID" },
      ],
    });

    const records = await call("GET", "/usage/records?page=1&limit=20", a.cookie);
    expect(records.status).toBe(200);
    const items = records.body?.data?.items as Array<{ provider: string; costBasis: string; cost: number | null; priceSource: string | null }>;
    expect(items).toHaveLength(3);
    const actual = items.find((r) => r.costBasis === "actual");
    const estimated = items.find((r) => r.costBasis === "estimated");
    const unknown = items.find((r) => r.costBasis === "none");
    expect(actual?.cost).toBeCloseTo(0.0123, 6);
    expect(estimated?.cost).toBeCloseTo(0.006, 6);
    expect(estimated?.priceSource).toBe("itest price fixture v1");
    expect(unknown?.cost).toBeNull();

    // Isolation: user B sees nothing of user A.
    const others = await call("GET", "/usage/records", b.cookie);
    expect((others.body?.data?.items as unknown[]).length).toBe(0);
    const bSummary = await call("GET", "/usage/summary", b.cookie);
    expect(bSummary.body?.data?.totalRequests).toBe(0);

    // Provider filter.
    const filtered = await call("GET", "/usage/records?provider=openai", a.cookie);
    expect((filtered.body?.data?.items as Array<{ provider: string }>).every((r) => r.provider === "openai")).toBe(true);
    expect((filtered.body?.data?.items as unknown[]).length).toBe(1);

    // Summary aggregates actual and estimated separately, and counts the failure.
    const summary = await call("GET", "/usage/summary", a.cookie);
    const data = summary.body?.data as unknown as { totalRequests: number; failedRequests: number; costActual: number | null; costEstimated: number | null; byProvider: unknown[] };
    expect(data.totalRequests).toBe(3);
    expect(data.failedRequests).toBe(1);
    expect(data.costActual).toBeCloseTo(0.0123, 6);
    expect(data.costEstimated).toBeCloseTo(0.006, 6);
    expect(data.byProvider).toHaveLength(2);

    // Invalid range is rejected.
    const bad = await call("GET", "/usage/records?from=2026-05-01&to=2026-04-01", a.cookie);
    expect(bad.status).toBeGreaterThanOrEqual(400);
  });
});
