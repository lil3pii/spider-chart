import { describe, expect, it } from "vitest";
import { AdapterError } from "@/lib/ai/errors";
import { createOpenAIAdapter, mapHttpStatus, OPENAI_BASE_URL, type FetchLike } from "@/lib/ai/adapters/openai";

// Built from parts so no key-shaped literal sits in the repository (the secret scan would flag it).
const KEY = ["sk", "proj", "TESTKEY0123456789ABCDEF"].join("-");
const CANARY = ["sk", "proj", "PROVIDERECHO987654321XYZ"].join("-");

type Recorded = { url: string; init: RequestInit };
function fake(respond: (call: Recorded) => Response | Promise<Response>) {
  const calls: Recorded[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    const call = { url, init: init ?? {} };
    calls.push(call);
    return respond(call);
  };
  return { calls, adapter: createOpenAIAdapter({ fetch: fetchFn, now: () => new Date("2026-11-11T00:00:00Z") }) };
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

describe("OpenAI adapter: connection check", () => {
  it("calls GET /models with the key as a Bearer token", async () => {
    const { adapter, calls } = fake(() => json({ data: [] }));
    await adapter.validateConnection(KEY);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${OPENAI_BASE_URL}/models`);
    expect(calls[0]?.init.method).toBe("GET");
    expect(header(calls[0]!, "authorization")).toBe(`Bearer ${KEY}`);
  });

  it("maps a rejected key to a non-retryable invalid_key error without echoing the key", async () => {
    const { adapter } = fake(() => json({ error: { message: CANARY } }, 401));
    const error = await rejection(adapter.validateConnection(KEY));
    expect(error.code).toBe("invalid_key");
    expect(error.retryable).toBe(false);
    expect(error.message).not.toContain(CANARY);
    expect(error.message).not.toContain(KEY);
  });
});

describe("OpenAI adapter: model list", () => {
  it("normalizes ids, keeps pricing and free status unknown, and skips malformed rows", async () => {
    const { adapter } = fake(() =>
      json({
        data: [
          { id: "gpt-5-mini", object: "model", owned_by: "openai", context_window: 400000 },
          { id: "gpt-4.1", object: "model", owned_by: "openai" },
          { object: "model", owned_by: "openai" },
        ],
      }),
    );
    const models = await adapter.listModels(KEY);
    expect(models).toHaveLength(2);
    expect(models[0]).toEqual({
      provider: "openai", modelId: "gpt-5-mini", displayName: "gpt-5-mini", enabled: true,
      structuredOutput: "unknown", isFree: null, maxContext: 400000, fetchedAt: "2026-11-11T00:00:00.000Z",
    });
    expect(models[1]?.maxContext).toBeNull();
    expect(models.every((m) => m.isFree === null)).toBe(true);
  });

  it("rejects a response without a data array", async () => {
    const { adapter } = fake(() => json({ object: "list" }));
    expect((await rejection(adapter.listModels(KEY))).code).toBe("provider_error");
  });
});

describe("OpenAI adapter: chat", () => {
  const reply = { id: "cmpl_1", object: "chat.completion", choices: [{ message: { role: "assistant", content: '{"ok":true}' } }], usage: { prompt_tokens: 12, completion_tokens: 34 } };

  it("posts to /chat/completions with max_completion_tokens and json_object when requested", async () => {
    const { adapter, calls } = fake(() => json(reply));
    const result = await adapter.sendChat({
      apiKey: KEY, modelId: "gpt-5-mini", messages: [{ role: "user", content: "hi" }],
      responseFormat: "json", timeoutMs: 5000, maxOutputTokens: 64,
    });
    expect(calls[0]?.url).toBe(`${OPENAI_BASE_URL}/chat/completions`);
    expect(calls[0]?.init.method).toBe("POST");
    expect(header(calls[0]!, "authorization")).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    expect(body.model).toBe("gpt-5-mini");
    expect(body.max_completion_tokens).toBe(64);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(result.text).toBe('{"ok":true}');
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 34, costUsd: null });
    expect(result.providerRequestId).toBe("cmpl_1");
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("omits optional parameters when they are not requested", async () => {
    const { adapter, calls } = fake(() => json(reply));
    await adapter.sendChat({ apiKey: KEY, modelId: "gpt-5-mini", messages: [{ role: "user", content: "hi" }], responseFormat: "text", timeoutMs: 5000 });
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    expect("max_completion_tokens" in body).toBe(false);
    expect("response_format" in body).toBe(false);
  });

  it("maps rate limits with Retry-After, and provider errors, to the closed error set", async () => {
    const limited = fake(() => json({ error: { type: "rate_limit_error" } }, 429, { "retry-after": "7" }));
    const error = await rejection(limited.adapter.sendChat({ apiKey: KEY, modelId: "gpt-5-mini", messages: [], responseFormat: "text", timeoutMs: 5000 }));
    expect(error.code).toBe("rate_limited");
    expect(error.retryable).toBe(true);
    expect(error.retryAfterSeconds).toBe(7);

    const server = fake(() => json({ error: { type: "server_error" } }, 502));
    expect((await rejection(server.adapter.sendChat({ apiKey: KEY, modelId: "gpt-5-mini", messages: [], responseFormat: "text", timeoutMs: 5000 }))).retryable).toBe(true);
  });

  it("maps an aborted call to timeout and a transport failure to network_error", async () => {
    const hanging = fake((call) => new Promise<Response>((_resolve, reject) => {
      // A real fetch rejects with TimeoutError when its signal aborts; emulate that.
      call.init.signal?.addEventListener("abort", () => reject(new DOMException("This operation was aborted", "TimeoutError")));
    }));
    const timeoutError = await rejection(hanging.adapter.sendChat({ apiKey: KEY, modelId: "gpt-5-mini", messages: [], responseFormat: "text", timeoutMs: 30 }));
    expect(timeoutError.code).toBe("timeout");
    expect(timeoutError.retryable).toBe(true);

    const broken = fake(() => {
      throw new TypeError("fetch failed");
    });
    const networkError = await rejection(broken.adapter.sendChat({ apiKey: KEY, modelId: "gpt-5-mini", messages: [], responseFormat: "text", timeoutMs: 5000 }));
    expect(networkError.code).toBe("network_error");
    expect(networkError.retryable).toBe(true);
  });

  it("rejects a non-JSON body and an error payload served as 200", async () => {
    const html = fake(() => new Response("<html>oops</html>", { status: 200 }));
    expect((await rejection(html.adapter.sendChat({ apiKey: KEY, modelId: "gpt-5-mini", messages: [], responseFormat: "text", timeoutMs: 5000 }))).code).toBe("provider_error");

    const errorBody = fake(() => json({ error: { message: CANARY } }));
    const error = await rejection(errorBody.adapter.sendChat({ apiKey: KEY, modelId: "gpt-5-mini", messages: [], responseFormat: "text", timeoutMs: 5000 }));
    expect(error.code).toBe("provider_error");
    expect(error.message).not.toContain(CANARY);
  });
});

describe("OpenAI adapter: status mapping", () => {
  it("maps statuses to the documented closed set", () => {
    expect(mapHttpStatus(401, null).code).toBe("invalid_key");
    expect(mapHttpStatus(403, null).code).toBe("permission_denied");
    expect(mapHttpStatus(404, null).code).toBe("model_unavailable");
    expect(mapHttpStatus(408, null).code).toBe("timeout");
    expect(mapHttpStatus(429, "3").retryAfterSeconds).toBe(3);
    expect(mapHttpStatus(400, null).code).toBe("bad_request");
    expect(mapHttpStatus(422, null).code).toBe("bad_request");
    expect(mapHttpStatus(500, null).retryable).toBe(true);
    expect(mapHttpStatus(503, null).code).toBe("provider_error");
  });
});
