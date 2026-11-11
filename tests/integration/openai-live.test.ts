// Opt-in live check against the real OpenAI API (REQ-PRV-01, Phase 10 acceptance). Skipped unless a key is provided:
//   OPENAI_API_KEY=[real key]  [OPENAI_TEST_MODEL=gpt-5-mini]  npm run test
// The key is read from the environment only and is never stored or logged. A model list call costs
// nothing; the tiny chat is bounded by maxOutputTokens. Never used without the owner's configured key.
import { describe, expect, it } from "vitest";
import { createOpenAIAdapter } from "@/lib/ai/adapters/openai";
import { AdapterError } from "@/lib/ai/errors";

const key = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_TEST_MODEL;

describe.skipIf(!key)("OpenAI live", () => {
  const adapter = createOpenAIAdapter();

  it("accepts the real key and rejects a bogus one", async () => {
    await adapter.validateConnection(key as string);
    await expect(adapter.validateConnection(["sk", "proj", "0".repeat(40)].join("-"))).rejects.toBeInstanceOf(AdapterError);
  });

  it("lists models with plausible shape", async () => {
    const models = await adapter.listModels(key as string);
    expect(models.length).toBeGreaterThan(5);
    expect(models.every((m) => m.modelId.length > 0 && m.provider === "openai")).toBe(true);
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
