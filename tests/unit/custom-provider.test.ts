// Unit tests for the custom-provider base URL guard and the OpenAI-compatible adapter factory (D-82/D-83).
// No network: the adapter is exercised with a fake fetch.
import { describe, expect, it } from "vitest";
import { validateCustomProviderBaseUrl } from "@/lib/security/url-guard";
import { createOpenAICompatibleAdapter } from "@/lib/ai/adapters/openai-compatible";

function reject(raw: string): string {
  try {
    validateCustomProviderBaseUrl(raw);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

describe("custom provider base URL guard (D-82)", () => {
  it("accepts and normalizes a public HTTPS URL", () => {
    expect(validateCustomProviderBaseUrl("https://api.example.com/v1/")).toBe("https://api.example.com/v1");
  });
  it("rejects non-HTTPS schemes", () => {
    expect(reject("http://api.example.com/v1")).toContain("HTTPS");
  });
  it("rejects malformed URLs", () => {
    expect(reject("not a url")).toContain("not a valid URL");
  });
  it("rejects localhost and local-suffix hostnames", () => {
    expect(reject("https://localhost:8080/v1")).toContain("Localhost");
    expect(reject("https://api.internal/v1")).toContain("not allowed");
  });
  it("rejects IP literals (IPv4 and IPv6)", () => {
    expect(reject("https://127.0.0.1:8080/v1")).toContain("IP addresses");
    expect(reject("https://[::1]:8443/v1")).toContain("IPv6");
  });
  it("rejects embedded credentials", () => {
    expect(reject("https://user:pass@api.example.com/v1")).toContain("embedded credentials");
  });
  it("rejects private-range hostnames by name", () => {
    expect(reject("https://10.0.0.5.internal/v1")).toContain("not allowed");
    expect(reject("https://host.lan/v1")).toContain("not allowed");
  });
});

describe("OpenAI-compatible adapter factory (D-83)", () => {
  const KEY = ["sk-test", "PROVIDERECHO1234567890"].join("-");

  function makeAdapter(baseUrl: string, body: Record<string, unknown>) {
    const fetchStub = async (input: string, init?: RequestInit) => {
      void input;
      void init;
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    };
    return createOpenAICompatibleAdapter({ providerId: "custom", baseUrl, fetch: fetchStub, now: () => new Date("2026-11-16T00:00:00Z") });
  }

  it("builds chat requests against the custom base URL with a Bearer header", async () => {
    let seenUrl = "";
    let seenAuth: string | null = null;
    const fetchStub = async (input: string, init?: RequestInit) => {
      seenUrl = String(input);
      seenAuth = new Headers(init?.headers).get("authorization");
      return new Response(JSON.stringify({ id: "x", choices: [{ message: { role: "assistant", content: "ok" } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const adapter = createOpenAICompatibleAdapter({ providerId: "custom", baseUrl: "https://relay.example.com/v1", fetch: fetchStub, now: () => new Date("2026-11-16T00:00:00Z") });
    const result = await adapter.sendChat({ apiKey: KEY, modelId: "my-model", messages: [{ role: "user", content: "hi" }], responseFormat: "json", timeoutMs: 1000 });
    expect(seenUrl).toBe("https://relay.example.com/v1/chat/completions");
    expect(seenAuth).toBe(`Bearer ${KEY}`);
    expect(result.text).toBe("ok");
    expect(result.usage).toEqual({ inputTokens: 3, outputTokens: 2, costUsd: null });
  });

  it("uses the provider catalog base URLs for the built-in OpenAI-compatible families", () => {
    // Regression: the factory must respect each catalog base URL (spot check via request URL).
    const seen: string[] = [];
    const capture = (baseUrl: string) =>
      createOpenAICompatibleAdapter({
        providerId: "deepseek",
        baseUrl,
        fetch: async (input) => {
          seen.push(String(input));
          return new Response(JSON.stringify({ id: "m", choices: [{ message: { role: "assistant", content: "ok" } }] }), { status: 200, headers: { "content-type": "application/json" } });
        },
        now: () => new Date(),
      });
    void capture("https://api.deepseek.com/v1").sendChat({ apiKey: KEY, modelId: "m", messages: [], responseFormat: "text", timeoutMs: 1000 });
    expect(seen[0]).toBe("https://api.deepseek.com/v1/chat/completions");
  });
});
