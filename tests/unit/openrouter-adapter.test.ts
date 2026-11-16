import { describe, expect, it } from "vitest";
import { AdapterError } from "@/lib/ai/errors";
import { createOpenRouterAdapter, mapHttpStatus, type FetchLike } from "@/lib/ai/adapters/openrouter";

// Built from parts so no key-shaped literal sits in the repository (the secret scan would flag it).
const KEY = ["sk-or", "v1", "TESTKEY0123456789"].join("-");
const CANARY = ["sk-or", "v1", "PROVIDERECHO987654321"].join("-");

type Recorded = { url: string; init: RequestInit };
function fake(respond: (call: Recorded) => Response | Promise<Response>) {
  const calls: Recorded[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    const call = { url, init: init ?? {} };
    calls.push(call);
    return respond(call);
  };
  return { calls, adapter: createOpenRouterAdapter({ fetch: fetchFn, now: () => new Date("2026-10-19T00:00:00Z") }) };
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const header = (call: Recorded, name: string) => new Headers(call.init.headers).get(name);

async function rejection(promise: Promise<unknown>): Promise<AdapterError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AdapterError) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("OpenRouter adapter: connection check", () => {
  it("calls GET /key with the key as a Bearer token", async () => {
    const { adapter, calls } = fake(() => json({ data: { label: "x" } }));
    await adapter.validateConnection(KEY);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://openrouter.ai/api/v1/key");
    expect(calls[0]?.init.method).toBe("GET");
    expect(header(calls[0] as Recorded, "authorization")).toBe(`Bearer ${KEY}`);
  });
  it("maps a rejected key to invalid_key", async () => {
    const { adapter } = fake(() => json({ error: { code: 401, message: CANARY } }, 401));
    expect((await rejection(adapter.validateConnection(KEY))).code).toBe("invalid_key");
  });
});

describe("OpenRouter adapter: model list", () => {
  const sample = {
    data: [
      { id: "meta/free-model:free", name: "Free One", context_length: 32000, pricing: { prompt: "0", completion: "0" }, supported_parameters: ["response_format"] },
      { id: "vendor/paid", name: "Paid", context_length: 200000, pricing: { prompt: "0.000003", completion: "0.000015" } },
      { id: "vendor/no-price" },
      { id: "vendor/half", pricing: { prompt: "0", completion: "0.00001" } },
      { name: "no id" },
      "junk",
    ],
  };

  it("does not send the key (the list is public) and maps pricing to free / paid / unknown", async () => {
    const { adapter, calls } = fake(() => json(sample));
    const models = await adapter.listModels(KEY);
    expect(header(calls[0] as Recorded, "authorization")).toBeNull();
    expect(models.map((m) => [m.modelId, m.isFree])).toEqual([
      ["meta/free-model:free", true], ["vendor/paid", false], ["vendor/no-price", null], ["vendor/half", false],
    ]);
    expect(models[0]).toMatchObject({ provider: "openrouter", displayName: "Free One", maxContext: 32000, enabled: true });
    expect(models[2]?.displayName).toBe("vendor/no-price");
  });
  it("never marks structured output as verified from documentation or supported_parameters", async () => {
    const { adapter } = fake(() => json(sample));
    expect((await adapter.listModels(KEY)).every((m) => m.structuredOutput === "unknown")).toBe(true);
  });
  it("rejects an unexpected response shape", async () => {
    const { adapter } = fake(() => json({ nope: true }));
    expect((await rejection(adapter.listModels(KEY))).code).toBe("provider_error");
  });
});

describe("OpenRouter adapter: chat", () => {
  const ok = { id: "gen-123", choices: [{ message: { role: "assistant", content: "hello" } }], usage: { prompt_tokens: 12, completion_tokens: 24, total_tokens: 36, cost: 0.001 } };
  const request = { apiKey: KEY, modelId: "vendor/model", messages: [{ role: "user" as const, content: "hi" }], responseFormat: "text" as const, timeoutMs: 5000 };

  it("posts the documented body and parses text, usage, cost and request id", async () => {
    const { adapter, calls } = fake(() => json(ok));
    const result = await adapter.sendChat({ ...request, maxOutputTokens: 50 });
    expect(calls[0]?.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(header(calls[0] as Recorded, "authorization")).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ model: "vendor/model", messages: [{ role: "user", content: "hi" }], stream: false, max_tokens: 50 });
    expect(result.text).toBe("hello");
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 24, costUsd: 0.001 });
    expect(result.providerRequestId).toBe("gen-123");
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });
  it("requests JSON mode only when asked", async () => {
    const { adapter, calls } = fake(() => json(ok));
    await adapter.sendChat({ ...request, responseFormat: "json" });
    expect(JSON.parse(String(calls[0]?.init.body)).response_format).toEqual({ type: "json_object" });
  });
  it("reports unknown usage as null, never as zero", async () => {
    const { adapter } = fake(() => json({ choices: [{ message: { content: "x" } }] }));
    const result = await adapter.sendChat(request);
    expect(result.usage).toEqual({ inputTokens: null, outputTokens: null, costUsd: null });
    expect(result.providerRequestId).toBeNull();
  });
  it("classifies a 200 without usable text precisely, and an error object as provider_error (D-77)", async () => {
    expect((await rejection(fake(() => json({ choices: [{ message: { content: null } }] })).adapter.sendChat(request))).code).toBe("empty_content");
    expect((await rejection(fake(() => json({ error: { code: 500, message: CANARY } })).adapter.sendChat(request))).code).toBe("provider_error");
    expect((await rejection(fake(() => json({ choices: [] })).adapter.sendChat(request))).code).toBe("empty_content");
  });
});

describe("OpenRouter adapter: error mapping and secrecy (REQ-KEY-04)", () => {
  const table: [number, string, boolean][] = [
    [400, "bad_request", false], [401, "invalid_key", false], [402, "insufficient_credits", false], [403, "permission_denied", false],
    [404, "model_unavailable", false], [408, "timeout", true], [422, "bad_request", false], [429, "rate_limited", true],
    [500, "provider_error", true], [503, "provider_error", true],
  ];
  for (const [status, code, retryable] of table) {
    it(`maps HTTP ${status} to ${code}`, async () => {
      const { adapter } = fake(() => json({ error: { code: status, message: `${CANARY} ${KEY}` } }, status));
      const error = await rejection(adapter.sendChat({ apiKey: KEY, modelId: "m", messages: [], responseFormat: "text", timeoutMs: 1000 }));
      expect(error.code).toBe(code);
      expect(error.retryable).toBe(retryable);
      expect(error.message.includes(CANARY)).toBe(false);
      expect(error.message.includes(KEY)).toBe(false);
    });
  }
  it("keeps the Retry-After hint of a rate limit", () => {
    expect(mapHttpStatus(429, "7").retryAfterSeconds).toBe(7);
    expect(mapHttpStatus(429, null).retryAfterSeconds).toBeUndefined();
    expect(mapHttpStatus(429, "soon").retryAfterSeconds).toBeUndefined();
  });
  it("maps a network failure to network_error and never leaks the key", async () => {
    const { adapter } = fake(() => { throw new TypeError(`fetch failed for ${KEY}`); });
    const error = await rejection(adapter.validateConnection(KEY));
    expect(error.code).toBe("network_error");
    expect(error.retryable).toBe(true);
    expect(error.message.includes(KEY)).toBe(false);
  });
  it("maps an expired timeout to timeout", async () => {
    const { adapter } = fake(({ init }) => new Promise<Response>((_resolve, reject) => {
      (init.signal as AbortSignal).addEventListener("abort", () => reject((init.signal as AbortSignal).reason));
    }));
    const error = await rejection(adapter.sendChat({ apiKey: KEY, modelId: "m", messages: [], responseFormat: "text", timeoutMs: 20 }));
    expect(error.code).toBe("timeout");
  });
  it("treats a caller abort as a network error, not a timeout", async () => {
    const controller = new AbortController();
    const { adapter } = fake(({ init }) => new Promise<Response>((_resolve, reject) => {
      (init.signal as AbortSignal).addEventListener("abort", () => reject((init.signal as AbortSignal).reason));
    }));
    const pending = rejection(adapter.sendChat({ apiKey: KEY, modelId: "m", messages: [], responseFormat: "text", timeoutMs: 5000, signal: controller.signal }));
    controller.abort();
    expect((await pending).code).toBe("network_error");
  });
  it("treats an unparseable success body as a provider error", async () => {
    const { adapter } = fake(() => new Response("<html>oops</html>", { status: 200 }));
    expect((await rejection(adapter.validateConnection(KEY))).code).toBe("provider_error");
  });
});
