// Provider layer contracts (Master Prompt section 4). Docs: docs/API_PROVIDERS.md.
// No response schema contains key material: connectionSchema is strict and exposes only a mask.
import { z } from "zod";
import {
  idSchema,
  isoDateTimeSchema,
  paginatedSchema,
  paginationQuerySchema,
  queryBooleanSchema,
} from "./common";

export const providerIdSchema = z.enum([
  "openrouter",
  "openai",
  "anthropic",
  "gemini",
  "deepseek",
  "mistral",
  "xai",
  "groq",
  "together",
  "fireworks",
  "cerebras",
  "perplexity",
  "custom",
]);

export const connectionStatusSchema = z.enum(["untested", "valid", "invalid", "rate_limited", "error"]);

// Connection-level error codes: exactly what validateConnection/test-connection can produce and what
// the DB enum and this schema allow. The sendChat-only parsing codes of D-77 (empty_content,
// unsupported_content, truncated_content) live in the adapter taxonomy (src/lib/ai/errors.ts) only;
// a guard in src/lib/services/connections.ts keeps this enum exact.
export const providerErrorCodeSchema = z.enum([
  "invalid_key",
  "rate_limited",
  "model_unavailable",
  "timeout",
  "provider_error",
  "bad_request",
  "network_error",
  "permission_denied",
  "insufficient_credits",
]);

export const contextBreadthSchema = z.enum(["current_conversation", "memory_summary", "broader_relevant"]);

// ---- Connections -------------------------------------------------------------------------------

export const createConnectionRequestSchema = z
  .strictObject({
    provider: providerIdSchema,
    label: z.string().trim().min(1).max(60),
    /** Accepted on create and replace only; never returned. */
    apiKey: z.string().min(8).max(512),
    /** Custom providers only: the HTTPS base URL of an OpenAI-compatible API. Rejected for built-in providers. */
    baseUrl: z.string().max(300).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.provider === "custom") {
      if (!value.baseUrl) ctx.addIssue({ code: "custom", path: ["baseUrl"], message: "A custom provider needs a base URL" });
    } else if (value.baseUrl !== undefined) {
      ctx.addIssue({ code: "custom", path: ["baseUrl"], message: "baseUrl is only valid for custom providers" });
    }
  });

export const updateConnectionRequestSchema = z
  .strictObject({
    label: z.string().trim().min(1).max(60).optional(),
    apiKey: z.string().min(8).max(512).optional(),
    baseUrl: z.string().max(300).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: "At least one property is required" });

export const connectionSchema = z.strictObject({
  id: idSchema,
  provider: providerIdSchema,
  label: z.string(),
  /** Display mask built from the last four characters, e.g. "••••abcd". */
  keyMask: z.string(),
  status: connectionStatusSchema,
  lastError: providerErrorCodeSchema.nullable(),
  lastValidatedAt: isoDateTimeSchema.nullable(),
  isDefault: z.boolean(),
  /** Model used for chat when this is the default connection. */
  defaultModelId: z.string().nullable(),
  /** Custom providers only: the HTTPS base URL of the OpenAI-compatible API. Null for built-in providers. */
  baseUrl: z.string().nullable(),
  /** How much context the user allowed to be sent to this provider (Master Prompt section 12). */
  contextBreadth: contextBreadthSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const connectionListSchema = paginatedSchema(connectionSchema);
export const listConnectionsQuerySchema = paginationQuerySchema;

export const connectionTestResultSchema = z.strictObject({
  ok: z.boolean(),
  status: connectionStatusSchema,
  errorCode: providerErrorCodeSchema.nullable(),
  durationMs: z.number().int().nonnegative(),
});

// ---- Models ------------------------------------------------------------------------------------

export const structuredOutputSupportSchema = z.enum(["verified", "unknown", "unsupported"]);

export const modelSchema = z.strictObject({
  provider: providerIdSchema,
  modelId: z.string().min(1),
  displayName: z.string(),
  enabled: z.boolean(),
  structuredOutput: structuredOutputSupportSchema,
  /** null = unknown. "Free" is shown only when the provider data proves it. */
  isFree: z.boolean().nullable(),
  maxContext: z.number().int().positive().nullable(),
  fetchedAt: isoDateTimeSchema.nullable(),
});

export const listModelsQuerySchema = paginationQuerySchema.extend({
  connectionId: idSchema,
  refresh: queryBooleanSchema,
  freeOnly: queryBooleanSchema,
});

export const setDefaultModelRequestSchema = z.strictObject({
  connectionId: idSchema,
  modelId: z.string().min(1).max(200),
  contextBreadth: contextBreadthSchema,
  /** Must be true when the change switches provider; the service enforces it. */
  acknowledgedSwitchNotice: z.boolean(),
});

// ---- Adapter contract --------------------------------------------------------------------------

export const normalizedUsageSchema = z.strictObject({
  /** null when the provider did not report usage; cost is then labelled an estimate. */
  inputTokens: z.number().int().nonnegative().nullable(),
  outputTokens: z.number().int().nonnegative().nullable(),
  /** Cost in USD when the provider reports it (basis "actual"); null otherwise. */
  costUsd: z.number().nonnegative().nullable(),
});

export const adapterChatResultSchema = z.strictObject({
  text: z.string(),
  usage: normalizedUsageSchema,
  durationMs: z.number().int().nonnegative(),
  providerRequestId: z.string().nullable(),
});

export type ProviderId = z.infer<typeof providerIdSchema>;
export type ProviderErrorCode = z.infer<typeof providerErrorCodeSchema>;
export type Connection = z.infer<typeof connectionSchema>;
export type NormalizedModel = z.infer<typeof modelSchema>;
export type NormalizedUsage = z.infer<typeof normalizedUsageSchema>;
export type AdapterChatResult = z.infer<typeof adapterChatResultSchema>;

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

/** Server-only. `apiKey` is plaintext for the duration of one call and must never be logged. */
export type AdapterChatRequest = {
  apiKey: string;
  modelId: string;
  messages: ChatMessage[];
  responseFormat: "text" | "json";
  timeoutMs: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
};

export { AdapterError } from "../lib/ai/errors";

export interface AIProviderAdapter {
  readonly id: ProviderId;
  /** Resolves when the key is accepted; throws AdapterError otherwise. */
  validateConnection(apiKey: string, signal?: AbortSignal): Promise<void>;
  listModels(apiKey: string, signal?: AbortSignal): Promise<NormalizedModel[]>;
  sendChat(request: AdapterChatRequest): Promise<AdapterChatResult>;
}
