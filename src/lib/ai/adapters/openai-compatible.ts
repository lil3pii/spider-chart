// Generic OpenAI-compatible adapter (D-83). One implementation serves every provider that genuinely
// speaks the OpenAI Chat Completions protocol (OpenAI, Gemini's compatibility endpoint, DeepSeek,
// Mistral, xAI, Groq, Together, Fireworks, Cerebras, Perplexity and user-configured custom
// providers). The base URL comes from the provider catalog or from a validated custom connection.
// The base URL is never user-supplied for built-in providers: it is a catalog constant (no SSRF).
import type { AIProviderAdapter, AdapterChatRequest, AdapterChatResult, NormalizedModel, ProviderId } from "@/contracts/providers";
import { AdapterError } from "@/lib/ai/errors";
import { extractAssistantText } from "./message-content";
import { createHardenedFetch } from "./hardened-fetch";

export const MAX_BODY_CHARS = 8_000_000;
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

// D-82: OpenAI-compatible providers distinguish permission/privacy restrictions (403) and credit
// requirements (402) from real authentication failures. Overlay applied after the base mapping.
export function mapCompatibleStatus(status: number, retryAfterHeader: string | null): AdapterError {
  if (status === 403) return new AdapterError("permission_denied", false);
  if (status === 402) return new AdapterError("insufficient_credits", false);
  return mapHttpStatus(status, retryAfterHeader);
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const asCount = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null);

export function createOpenAICompatibleAdapter(options: {
  providerId: ProviderId;
  baseUrl: string;
  /** Which output-token parameter the chat endpoint accepts (catalog metadata, D-83). */
  tokenParam?: "max_completion_tokens" | "max_tokens";
  fetch?: FetchLike;
  now?: () => Date;
}): AIProviderAdapter {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const tokenParam = options.tokenParam ?? "max_tokens";
  // Production transport: hardened fetch (DNS validation + pinning, manual redirects, size cap).
  // Tests inject their own fetch via the `fetch` option — same call signature.
  const doFetch: FetchLike = (options.fetch ?? createHardenedFetch({ maxRedirects: 3 })) as FetchLike;
  const now = options.now ?? (() => new Date());
  const providerId = options.providerId;

  async function call({ method, path, apiKey, body, timeoutMs, signal }: Call): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}`, {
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

    if (!response.ok) throw mapCompatibleStatus(response.status, response.headers.get("retry-after"));

    const text = await response.text().catch(() => "");
    if (text.length > MAX_BODY_CHARS) throw new AdapterError("provider_error", false);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new AdapterError("provider_error", false);
    }
  }

  return {
    id: providerId,

    async validateConnection(apiKey, signal) {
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
        // Providers differ in the context field name: OpenRouter-style `context_length` vs OpenAI-style `context_window`.
        const rawContext = typeof model.context_length === "number" ? model.context_length : typeof model.context_window === "number" ? model.context_window : null;
        const context = rawContext !== null && rawContext > 0 ? Math.round(rawContext) : null;
        // OpenAI-compatible providers do not expose reliable free-tier metadata: isFree stays unknown.
        models.push({
          provider: providerId,
          modelId: model.id,
          displayName: model.id,
          enabled: true,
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
            ...(request.maxOutputTokens !== undefined ? { [tokenParam]: request.maxOutputTokens } : {}),
            ...(request.responseFormat === "json" ? { response_format: { type: "json_object" } } : {}),
          },
        }),
      );
      if (!json || json.error) throw new AdapterError("provider_error", false);

      const text = extractAssistantText(json);
      const usage = asRecord(json.usage);
      return {
        text,
        usage: { inputTokens: asCount(usage?.prompt_tokens), outputTokens: asCount(usage?.completion_tokens), costUsd: null },
        durationMs: Math.round(performance.now() - started),
        providerRequestId: typeof json.id === "string" ? json.id : null,
      };
    },
  };
}
