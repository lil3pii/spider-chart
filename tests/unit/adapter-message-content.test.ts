import { describe, expect, it } from "vitest";
import { AdapterError } from "@/lib/ai/errors";
import { createOpenRouterAdapter } from "@/lib/ai/adapters/openrouter";
import { createOpenAIAdapter } from "@/lib/ai/adapters/openai";

// Built from parts so no key-shaped literal sits in the repository (the secret scan would flag it).
const KEY = ["sk-test", "PROVIDERECHO1234567890"].join("-");
const CANARY = "REASONING-CANARY-PROVIDER-TEXT";

// One case table executed against BOTH adapters (decisions D-77/D-78), so their classification of the same
// response shape can never drift apart. Content shapes 1-6, finish_reason 7-8 (length always truncates),
// reasoning isolation 9. Pure fakes: no network request is possible here.
type Case = {
  name: string;
  body: Record<string, unknown>;
  expect: { kind: "text"; text: string } | { kind: "code"; code: string };
};

const completion = (content: unknown, finishReason: unknown = "stop", extraMessage: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "gen-1",
  choices: [{ message: { role: "assistant", content, ...extraMessage }, finish_reason: finishReason }],
});

const cases: Case[] = [
  { name: "1 normal string content returns the text", body: completion("hello"), expect: { kind: "text", text: "hello" } },
  { name: "2 empty string content is preserved (the orchestrator repair flow handles it)", body: completion(""), expect: { kind: "text", text: "" } },
  { name: "3 null content is empty_content, not a generic provider_error", body: completion(null), expect: { kind: "code", code: "empty_content" } },
  { name: "4 missing content is empty_content", body: { choices: [{ message: { role: "assistant" }, finish_reason: "stop" }] }, expect: { kind: "code", code: "empty_content" } },
  { name: "5 documented text-part array content is concatenated", body: completion([{ type: "text", text: "a" }, { type: "text", text: "b" }]), expect: { kind: "text", text: "ab" } },
  { name: "6 unsupported non-string content is unsupported_content", body: completion(42), expect: { kind: "code", code: "unsupported_content" } },
  { name: "6b an array with non-text parts is unsupported_content", body: completion([{ type: "image_url", image_url: { url: CANARY } }]), expect: { kind: "code", code: "unsupported_content" } },
  { name: "7 finish_reason length with no content is truncated_content", body: completion(null, "length"), expect: { kind: "code", code: "truncated_content" } },
  { name: "7b non-empty string + finish_reason length is truncated_content (never a successful path)", body: completion('{"partial":', "length"), expect: { kind: "code", code: "truncated_content" } },
  { name: "7c empty string + finish_reason length is truncated_content", body: completion("", "length"), expect: { kind: "code", code: "truncated_content" } },
  { name: "7d text-part array + finish_reason length is truncated_content", body: completion([{ type: "text", text: "a" }], "length"), expect: { kind: "code", code: "truncated_content" } },
  { name: "8 normal completion returns the text", body: completion("ok", "stop"), expect: { kind: "text", text: "ok" } },
  { name: "9 reasoning fields beside null content are never returned as the answer", body: completion(null, "stop", { reasoning: CANARY, reasoning_content: CANARY }), expect: { kind: "code", code: "empty_content" } },
];

type FetchStub = (input: string, init?: RequestInit) => Promise<Response>;

function makeAdapter(provider: "openrouter" | "openai", body: Record<string, unknown>) {
  const fetchFn: FetchStub = async () =>
    new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  const now = () => new Date("2026-11-12T00:00:00Z");
  return provider === "openrouter"
    ? createOpenRouterAdapter({ fetch: fetchFn, now })
    : createOpenAIAdapter({ fetch: fetchFn, now });
}

const request = { apiKey: KEY, modelId: "vendor/model", messages: [{ role: "user" as const, content: "hi" }], responseFormat: "text" as const, timeoutMs: 1000 };

async function rejection(promise: Promise<unknown>): Promise<AdapterError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AdapterError) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe.each(["openrouter", "openai"] as const)("assistant message parsing (%s)", (provider) => {
  for (const testCase of cases) {
    it(testCase.name, async () => {
      const adapter = makeAdapter(provider, testCase.body);

      if (testCase.expect.kind === "text") {
        const result = await adapter.sendChat(request);
        expect(result.text).toBe(testCase.expect.text);
        expect(JSON.stringify(result).includes(CANARY)).toBe(false);
        expect(JSON.stringify(result).includes(KEY)).toBe(false);
      } else {
        const error = await rejection(adapter.sendChat(request));
        expect(error.code).toBe(testCase.expect.code);
        expect(error.retryable).toBe(false);
        expect(error.message.includes(CANARY)).toBe(false);
        expect(error.message.includes(KEY)).toBe(false);
      }
    });
  }
});
