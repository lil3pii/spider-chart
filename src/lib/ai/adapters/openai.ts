// Official OpenAI adapter (REQ-PRV-01, decision D-72). Endpoints verified against the official API
// reference (https://platform.openai.com/docs/api-reference):
//   GET  /models              Bearer-authenticated; validates a key and lists models
//   POST /chat/completions    chat; errors are {error:{message,type,code}} with 401/404/429/4xx/5xx
// The base URL is a constant: there is no user-supplied URL, so there is no SSRF surface (SECURITY.md T6).
// OpenAI does not report cost in the response: cost stays null here and the usage dashboard estimates
// it from the versioned price table (D-71). Free/paid status is not exposed by this endpoint either,
// so isFree stays null ("unknown") instead of an assumption.
import type { AIProviderAdapter, AdapterChatRequest, AdapterChatResult, NormalizedModel } from "@/contracts/providers";
import { AdapterError } from "@/lib/ai/errors";

export const OPENAI_BASE_URL = "https://api.openai.com/v1";
const MAX_BODY_CHARS = 8_000_000;
const VALIDATE_TIMEOUT_MS = 15_000;
const LIST_TIMEOUT_MS = 20_000;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

type Call = { method: "GET" | "POST"; path: string; apiKey?: string; body?: unknown; timeoutMs: number; signal?: AbortSignal | undefined };

/** Maps an HTTP status to the closed error set. The provider's own message text is never used. */
export function mapHttpStatus(status: number, retryAfterHeader: string | null): AdapterError {
  const retryAfter = retryAfterHeader && Number.isFinite(Number(retryAfterHeader)) ? Math.max(0, Math.ceil(Number(retryAfterHeader))) : undefined;
  if (status === 401 || status === 403) return new AdapterError("invalid_key", false);
  if (status === 404) return new AdapterError("model_unavailable", false);
  if (status === 408) return new AdapterError("timeout", true);
  if (status === 429) return new AdapterError("rate_limited", true, retryAfter);
  if (status === 400 || status === 413 || status === 422) return new AdapterError("bad_request", false);
  return new AdapterError("provider_error", status >= 500);
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const asCount = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null);

export function createOpenAIAdapter(options: { fetch?: FetchLike; now?: () => Date } = {}): AIProviderAdapter {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const now = options.now ?? (() => new Date());

  async function call({ method, path, apiKey, body, timeoutMs, signal }: Call): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response: Response;
    try {
      response = await doFetch(`${OPENAI_BASE_URL}${path}`, {
        method,
        headers: {
          accept: "application/json",
          ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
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
    if (text.length > MAX_BODY_CHARS) throw new AdapterError("provider_error", false);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new AdapterError("provider_error", false);
    }
  }

  return {
    id: "openai",

    async validateConnection(apiKey, signal) {
      // An authenticated GET /models is the cheapest official way to prove the key works.
      await call({ method: "GET", path: "/models", apiKey, timeoutMs: VALIDATE_TIMEOUT_MS, signal });
    },

    async listModels(apiKey, signal): Promise<NormalizedModel[]> {
      const body = asRecord(await call({ method: "GET", path: "/models", apiKey, timeoutMs: LIST_TIMEOUT_MS, signal }));
      const list: unknown = body?.data;
      const data = Array.isArray(list) ? (list as unknown[]) : null;
      if (!data) throw new AdapterError("provider_error", false);

      const fetchedAt = now().toISOString();
      const models: NormalizedModel[] = [];
      for (const item of data) {
        const model = asRecord(item);
        if (!model || typeof model.id !== "string" || model.id.length === 0) continue;
        // The endpoint does not expose pricing or guaranteed context windows: keep both honest.
        const context = typeof model.context_window === "number" && model.context_window > 0 ? Math.round(model.context_window) : null;
        models.push({
          provider: "openai",
          modelId: model.id,
          displayName: model.id,
          enabled: true,
          // Never assumed from documentation: only a real validated round trip sets "verified".
          structuredOutput: "unknown",
          isFree: null,
          maxContext: context,
          fetchedAt,
        });
      }
      return models;
    },

    async sendChat(request: AdapterChatRequest): Promise<AdapterChatResult> {
      const started = performance.now();
      const json = asRecord(
        await call({
          method: "POST",
          path: "/chat/completions",
          apiKey: request.apiKey,
          timeoutMs: request.timeoutMs,
          signal: request.signal,
          body: {
            model: request.modelId,
            messages: request.messages,
            stream: false,
            // max_completion_tokens is the current documented parameter name.
            ...(request.maxOutputTokens !== undefined ? { max_completion_tokens: request.maxOutputTokens } : {}),
            ...(request.responseFormat === "json" ? { response_format: { type: "json_object" } } : {}),
          },
        }),
      );
      if (!json || json.error) throw new AdapterError("provider_error", false);

      const choices = Array.isArray(json.choices) ? (json.choices as unknown[]) : [];
      const message = asRecord(asRecord(choices[0])?.message);
      const content = message?.content;
      if (typeof content !== "string") throw new AdapterError("provider_error", false);

      const usage = asRecord(json.usage);
      return {
        text: content,
        usage: { inputTokens: asCount(usage?.prompt_tokens), outputTokens: asCount(usage?.completion_tokens), costUsd: null },
        durationMs: Math.round(performance.now() - started),
        providerRequestId: typeof json.id === "string" ? json.id : null,
      };
    },
  };
}
