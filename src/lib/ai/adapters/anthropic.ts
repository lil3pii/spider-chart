// Native Anthropic adapter (D-83): the Anthropic Messages API is not OpenAI-compatible
// (x-api-key auth, anthropic-version header, system as a top-level parameter, content as a
// block array). Endpoints verified against https://docs.anthropic.com/en/api:
//   GET  /v1/models            validates a key and lists models (paginated; first page is enough here)
//   POST /v1/messages          chat; max_tokens is required; errors are {type:"error",error:{type,message}}
// The base URL is a constant: there is no user-supplied URL, so there is no SSRF surface (SECURITY.md T6).
// Anthropic does not report cost: cost stays null and the usage dashboard estimates from the price table.
import type { AIProviderAdapter, AdapterChatRequest, AdapterChatResult, NormalizedModel } from "@/contracts/providers";
import { AdapterError } from "@/lib/ai/errors";

export const ANTHROPIC_BASE_URL = "https://api.anthropic.com";
const ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_MAX_TOKENS = 2048;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

type Call = { method: "GET" | "POST"; path: string; apiKey: string; body?: unknown; timeoutMs: number; signal?: AbortSignal | undefined };

/** Maps an HTTP status to the closed error set. The provider's own message text is never used. */
export function mapHttpStatus(status: number, retryAfterHeader: string | null): AdapterError {
  const retryAfter = retryAfterHeader && Number.isFinite(Number(retryAfterHeader)) ? Math.max(0, Math.ceil(Number(retryAfterHeader))) : undefined;
  if (status === 401) return new AdapterError("invalid_key", false);
  if (status === 403 || status === 451) return new AdapterError("permission_denied", false);
  if (status === 404) return new AdapterError("model_unavailable", false);
  if (status === 408) return new AdapterError("timeout", true);
  if (status === 429) return new AdapterError("rate_limited", true, retryAfter);
  if (status === 400 || status === 413 || status === 422) return new AdapterError("bad_request", false);
  return new AdapterError("provider_error", status >= 500);
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const asCount = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null);

export function createAnthropicAdapter(options: { fetch?: FetchLike; now?: () => Date } = {}): AIProviderAdapter {
  const baseUrl = ANTHROPIC_BASE_URL;
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const now = options.now ?? (() => new Date());

  async function call({ method, path, apiKey, body, timeoutMs, signal }: Call): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method,
        headers: {
          accept: "application/json",
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: combined,
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (timeout.aborted || name === "TimeoutError") throw new AdapterError("timeout", true);
      throw new AdapterError("network_error", true);
    }

    if (!response.ok) throw mapHttpStatus(response.status, response.headers.get("retry-after"));

    const text = await response.text().catch(() => "");
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new AdapterError("provider_error", false);
    }
  }

  function textOf(json: Record<string, unknown>): string {
    const blocks = Array.isArray(json.content) ? json.content : [];
    let text = "";
    for (const block of blocks) {
      const record = asRecord(block);
      if (record?.type === "text" && typeof record.text === "string") text += record.text;
    }
    return text;
  }

  return {
    id: "anthropic",

    async validateConnection(apiKey, signal) {
      await call({ method: "GET", path: "/v1/models?limit=1", apiKey, timeoutMs: 15_000, signal });
    },

    async listModels(apiKey, signal): Promise<NormalizedModel[]> {
      const body = asRecord(await call({ method: "GET", path: "/v1/models?limit=100", apiKey, timeoutMs: 20_000, signal }));
      const list: unknown = body?.data;
      const data = Array.isArray(list) ? (list as unknown[]) : null;
      if (!data) throw new AdapterError("provider_error", false);

      const fetchedAt = now().toISOString();
      const models: NormalizedModel[] = [];
      for (const item of data) {
        const model = asRecord(item);
        if (!model || typeof model.id !== "string" || model.id.length === 0) continue;
        models.push({
          provider: "anthropic",
          modelId: model.id,
          displayName: typeof model.display_name === "string" && model.display_name ? model.display_name : model.id,
          enabled: true,
          structuredOutput: "unknown",
          isFree: null,
          maxContext: null,
          fetchedAt,
        });
      }
      return models;
    },

    async sendChat(request: AdapterChatRequest): Promise<AdapterChatResult> {
      const started = performance.now();
      const system = request.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
      const messages = request.messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role, content: m.content }));

      const json = asRecord(
        await call({
          method: "POST",
          path: "/v1/messages",
          apiKey: request.apiKey,
          timeoutMs: request.timeoutMs,
          signal: request.signal,
          body: {
            model: request.modelId,
            max_tokens: request.maxOutputTokens ?? DEFAULT_MAX_TOKENS,
            ...(system ? { system } : {}),
            messages,
            stream: false,
          },
        }),
      );
      if (!json || json.error) throw new AdapterError("provider_error", false);

      const blocks = Array.isArray(json.content) ? json.content : [];
      let text = "";
      for (const block of blocks) {
        const record = asRecord(block);
        if (record?.type === "text" && typeof record.text === "string") text += record.text;
      }
      const stopReason = typeof json.stop_reason === "string" ? json.stop_reason : null;
      // D-77 semantics adapted to Anthropic: a token-limit stop before any text is a truncation;
      // an empty reply still flows to the orchestrator's validation and single repair.
      if (text === "" && stopReason === "max_tokens") throw new AdapterError("truncated_content", false);

      const usage = asRecord(json.usage);
      return {
        text,
        usage: { inputTokens: asCount(usage?.input_tokens), outputTokens: asCount(usage?.output_tokens), costUsd: null },
        durationMs: Math.round(performance.now() - started),
        providerRequestId: typeof json.id === "string" ? json.id : null,
      };
    },
  };
}
