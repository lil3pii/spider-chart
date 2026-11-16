// Provider catalog (D-82/D-83): the single place that knows every built-in provider family, its
// protocol and its API base URL. Adapters are built from this table — adding a provider never
// touches the chat pipeline or the AI contract. Custom providers are per-connection and validated
// by the URL guard (src/lib/security/url-guard.ts).
import type { ProviderId } from "@/contracts/providers";

export type ProviderProtocol = "openrouter-native" | "openai-compatible" | "anthropic-native";
export type TokenParam = "max_completion_tokens" | "max_tokens";

export type ProviderCatalogEntry = {
  id: ProviderId;
  displayName: string;
  protocol: ProviderProtocol;
  /** HTTPS API base URL (no trailing endpoint paths). */
  baseUrl: string;
  /** Whether the provider exposes a model catalog endpoint the app can list. */
  supportsModelCatalog: boolean;
  /** Which output-token parameter the provider's chat endpoint accepts. */
  tokenParam: TokenParam;
};

export const PROVIDER_CATALOG: readonly ProviderCatalogEntry[] = [
  { id: "openrouter", displayName: "OpenRouter", protocol: "openrouter-native", baseUrl: "https://openrouter.ai/api/v1", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "openai", displayName: "OpenAI", protocol: "openai-compatible", baseUrl: "https://api.openai.com/v1", supportsModelCatalog: true, tokenParam: "max_completion_tokens" },
  { id: "anthropic", displayName: "Anthropic", protocol: "anthropic-native", baseUrl: "https://api.anthropic.com", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "gemini", displayName: "Google Gemini", protocol: "openai-compatible", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "deepseek", displayName: "DeepSeek", protocol: "openai-compatible", baseUrl: "https://api.deepseek.com/v1", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "mistral", displayName: "Mistral", protocol: "openai-compatible", baseUrl: "https://api.mistral.ai/v1", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "xai", displayName: "xAI", protocol: "openai-compatible", baseUrl: "https://api.x.ai/v1", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "groq", displayName: "Groq", protocol: "openai-compatible", baseUrl: "https://api.groq.com/openai/v1", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "together", displayName: "Together AI", protocol: "openai-compatible", baseUrl: "https://api.together.xyz/v1", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "fireworks", displayName: "Fireworks AI", protocol: "openai-compatible", baseUrl: "https://api.fireworks.ai/inference/v1", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "cerebras", displayName: "Cerebras", protocol: "openai-compatible", baseUrl: "https://api.cerebras.ai/v1", supportsModelCatalog: true, tokenParam: "max_tokens" },
  { id: "perplexity", displayName: "Perplexity", protocol: "openai-compatible", baseUrl: "https://api.perplexity.ai", supportsModelCatalog: true, tokenParam: "max_tokens" },
];

export const CATALOG_BY_ID = new Map(PROVIDER_CATALOG.map((entry) => [entry.id, entry]));
