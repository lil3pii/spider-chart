// Opt-in live check against the real OpenRouter API (REQ-PRV-01, Phase 5 acceptance). Double-gated, skipped unless BOTH:
//   OPENROUTER_API_KEY=[real key]  OPENROUTER_LIVE_TESTS=1  [OPENROUTER_TEST_MODEL=vendor/model:free]  npx vitest run tests/integration/openrouter-live.test.ts
// Free models are fine for this. The key is read from the environment only and is never stored or logged.
import { describe, expect, it } from "vitest";
import { createOpenRouterAdapter } from "@/lib/ai/adapters/openrouter";
import { AdapterError } from "@/lib/ai/errors";

const key = process.env.OPENROUTER_API_KEY;
const model = process.env.OPENROUTER_TEST_MODEL;
// Explicit opt-in gate (D-78): live tests never run from a default test/verify run, even when
// tests/setup.ts loads a real key from .env.local.
const liveEnabled = process.env.OPENROUTER_LIVE_TESTS === "1";

describe.skipIf(!key || !liveEnabled)("OpenRouter live", () => {
  const adapter = createOpenRouterAdapter();

  it("accepts the real key and rejects a bogus one", async () => {
    await adapter.validateConnection(key as string);
    await expect(adapter.validateConnection(["sk-or", "v1", "0".repeat(40)].join("-"))).rejects.toBeInstanceOf(AdapterError);
  });

  it("lists models with plausible shape", async () => {
    const models = await adapter.listModels(key as string);
    expect(models.length).toBeGreaterThan(50);
    expect(models.every((m) => m.modelId.length > 0 && m.provider === "openrouter")).toBe(true);
    expect(models.some((m) => m.isFree === true)).toBe(true);
  });

  it.skipIf(!model)("completes a tiny chat on the chosen model", async () => {
    const result = await adapter.sendChat({
      apiKey: key as string, modelId: model as string, responseFormat: "text", timeoutMs: 60_000, maxOutputTokens: 16,
      messages: [{ role: "user", content: "Reply with the single word: ok" }],
    });
    expect(result.text.length).toBeGreaterThan(0);
    expect(result.durationMs).toBeGreaterThan(0);
  });
});
