// OpenRouter adapter. Endpoints verified against the official API reference on 2026-10-19 (see docs/API_PROVIDERS.md):
//   GET  /api/v1/key               validates a key (Bearer); only the status is used
//   GET  /api/v1/models            public model list; pricing strings are USD per token
//   POST /api/v1/chat/completions  chat; errors are {error:{code,message}} with 400/401/402/404/429
// The base URL is a constant: there is no user-supplied URL, so there is no SSRF surface (SECURITY.md T6).
import type { AIProviderAdapter, AdapterChatRequest, AdapterChatResult, NormalizedModel } from "@/contracts/providers";
import { AdapterError } from "@/lib/ai/errors";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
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
  if (status === 402) return new AdapterError("provider_error", false); // insufficient credits
  return new AdapterError("provider_error", status >= 500);
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const asCount = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null);

export function createOpenRouterAdapter(options: { fetch?: FetchLike; now?: () => Date } = {}): AIProviderAdapter {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const now = options.now ?? (() => new Date());

  async function call({ method, path, apiKey, body, timeoutMs, signal }: Call): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response: Response;
    try {
      response = await doFetch(`${OPENROUTER_BASE_URL}${path}`, {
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
    id: "openrouter",

    async validateConnection(apiKey, signal) {
      await call({ method: "GET", path: "/key", apiKey, timeoutMs: VALIDATE_TIMEOUT_MS, signal });
    },

    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- required by the interface; the public list needs no key
    async listModels(_apiKey, signal): Promise<NormalizedModel[]> {
      // The model list is public: the key is deliberately not sent, to expose it as little as possible.
      const body = asRecord(await call({ method: "GET", path: "/models", timeoutMs: LIST_TIMEOUT_MS, signal }));
      const list: unknown = body?.data;
      const data = Array.isArray(list) ? (list as unknown[]) : null;
      if (!data) throw new AdapterError("provider_error", false);

      const fetchedAt = now().toISOString();
      const models: NormalizedModel[] = [];
      for (const item of data) {
        const model = asRecord(item);
        if (!model || typeof model.id !== "string" || model.id.length === 0) continue;
        const pricing = asRecord(model.pricing);
        const prompt = pricing && typeof pricing.prompt === "string" ? Number(pricing.prompt) : Number.NaN;
        const completion = pricing && typeof pricing.completion === "string" ? Number(pricing.completion) : Number.NaN;
        let isFree: boolean | null = null;
        if (Number.isFinite(prompt) && Number.isFinite(completion)) isFree = prompt === 0 && completion === 0;
        const context = typeof model.context_length === "number" && model.context_length > 0 ? Math.round(model.context_length) : null;
        models.push({
          provider: "openrouter",
          modelId: model.id,
          displayName: typeof model.name === "string" && model.name ? model.name : model.id,
          enabled: true,
          // Never assumed from documentation or supported_parameters: only a real validated round trip sets "verified".
          structuredOutput: "unknown",
          isFree,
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
            ...(request.maxOutputTokens !== undefined ? { max_tokens: request.maxOutputTokens } : {}),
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
      const cost = usage && typeof usage.cost === "number" && Number.isFinite(usage.cost) && usage.cost >= 0 ? usage.cost : null;
      return {
        text: content,
        usage: { inputTokens: asCount(usage?.prompt_tokens), outputTokens: asCount(usage?.completion_tokens), costUsd: cost },
        durationMs: Math.round(performance.now() - started),
        providerRequestId: typeof json.id === "string" ? json.id : null,
      };
    },
  };
}
