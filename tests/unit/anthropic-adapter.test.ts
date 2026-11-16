// Unit tests for the native Anthropic adapter (D-83). No network: fake fetch.
import { describe, expect, it } from "vitest";
import { createAnthropicAdapter, ANTHROPIC_BASE_URL } from "@/lib/ai/adapters/anthropic";
import { AdapterError } from "@/lib/ai/errors";

const KEY = ["sk-ant-test", "PROVIDERECHO1234567890"].join("-");

function fake(body: unknown, status = 200) {
  return async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  };
}

describe("Anthropic adapter (D-83)", () => {
  it("lists models from /v1/models with x-api-key and anthropic-version headers", async () => {
    let seenUrl = "";
    let seenHeaders: Record<string, string> = {};
    const adapter = createAnthropicAdapter({
      fetch: async (input, init) => {
        seenUrl = String(input);
        seenHeaders = Object.fromEntries(new Headers(init?.headers).entries());
        return new Response(JSON.stringify({ data: [{ id: "claude-sonnet-4-5", display_name: "Claude Sonnet 4.5" }] }), { status: 200 });
      },
      now: () => new Date("2026-11-16T00:00:00Z"),
    });
    const models = await adapter.listModels(KEY);
    expect(seenUrl).toBe(`${ANTHROPIC_BASE_URL}/v1/models?limit=100`);
    expect(seenHeaders["x-api-key"]).toBe(KEY);
    expect(seenHeaders["anthropic-version"]).toBe("2023-06-01");
    expect(models[0]).toMatchObject({ provider: "anthropic", modelId: "claude-sonnet-4-5", displayName: "Claude Sonnet 4.5", isFree: null });
  });

  it("maps the system message to the system parameter and joins text blocks", async () => {
    let seenBody: Record<string, unknown> = {};
    const adapter = createAnthropicAdapter({
      fetch: async (_input, init) => {
        seenBody = JSON.parse(String(init?.body));
        return new Response(JSON.stringify({ id: "msg_1", content: [{ type: "text", text: "{\"ok\":" }, { type: "text", text: "1}" }], usage: { input_tokens: 12, output_tokens: 34 }, stop_reason: "end_turn" }), { status: 200 });
      },
      now: () => new Date(),
    });
    const result = await adapter.sendChat({
      apiKey: KEY, modelId: "claude-sonnet-4-5", responseFormat: "json", timeoutMs: 1000,
      messages: [{ role: "system", content: "SYSTEM RULES" }, { role: "user", content: "hi" }],
    });
    expect(seenBody.system).toBe("SYSTEM RULES");
    expect(seenBody.messages).toEqual([{ role: "user", content: "hi" }]);
    expect(seenBody.max_tokens).toBe(2048);
    expect(result.text).toBe('{"ok":1}');
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 34, costUsd: null });
  });

  it("rejects 401 as invalid_key without echoing provider text", async () => {
    const adapter = createAnthropicAdapter({
      fetch: async () => new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "INVALID-PROVIDER-ECHO" } }), { status: 401 }),
      now: () => new Date(),
    });
    const rejection = await adapter
      .sendChat({ apiKey: KEY, modelId: "m", messages: [], responseFormat: "text", timeoutMs: 1000 })
      .then(
        () => null,
        (error: unknown): AdapterError | null => (error instanceof AdapterError ? error : null),
      );
    expect(rejection).not.toBeNull();
    expect(rejection?.name).toBe("AdapterError");
    expect(rejection?.code).toBe("invalid_key");
    expect(rejection?.message.startsWith("The provider rejected the API key")).toBe(true);
    expect(rejection?.message.includes("INVALID-PROVIDER-ECHO")).toBe(false);
  });
});
