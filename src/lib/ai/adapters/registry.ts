// The only place that knows which providers have an adapter. Services and components never branch
// on provider names — they use the catalog (src/lib/ai/providers/catalog.ts) and this registry.
// Built-in adapters are constructed once from the catalog; custom providers build a per-connection
// adapter from their validated base URL (getAdapterForConnection, D-82).
import type { AIProviderAdapter, ProviderId } from "@/contracts/providers";
import { PROVIDER_CATALOG } from "../providers/catalog";
import { createAnthropicAdapter } from "./anthropic";
import { createOpenAICompatibleAdapter } from "./openai-compatible";
import { createOpenRouterAdapter } from "./openrouter";

const builtIn: Partial<Record<ProviderId, AIProviderAdapter>> = {
  openrouter: createOpenRouterAdapter(),
  anthropic: createAnthropicAdapter(),
};
for (const entry of PROVIDER_CATALOG) {
  if (entry.protocol === "openai-compatible") builtIn[entry.id] = createOpenAICompatibleAdapter({ providerId: entry.id, baseUrl: entry.baseUrl, tokenParam: entry.tokenParam });
}

const overrides = new Map<ProviderId, AIProviderAdapter>();

/**
 * Providers a user can connect today. `custom` is always offered: it has no fixed adapter because its
 * adapter is built per connection from the user's own base URL (getAdapterForConnection, D-82).
 */
export function supportedProviders(): ProviderId[] {
  const builtIns = PROVIDER_CATALOG.map((entry) => entry.id).filter((id) => builtIn[id] !== undefined);
  return [...builtIns, "custom"];
}

/** Whether a provider can serve calls. `custom` always can: its adapter is built from the connection's base URL. */
export function isProviderSupported(id: ProviderId): boolean {
  return id === "custom" || overrides.has(id) || builtIn[id] !== undefined;
}

export function getAdapter(id: ProviderId): AIProviderAdapter {
  const adapter = overrides.get(id) ?? builtIn[id];
  if (!adapter) throw new Error(`No adapter for provider ${id}`);
  return adapter;
}

/**
 * Adapter for one connection. Custom providers build an OpenAI-compatible adapter around their
 * validated base URL; built-in providers resolve through the registry.
 */
export function getAdapterForConnection(connection: { provider: ProviderId; baseUrl: string | null }): AIProviderAdapter {
  if (connection.provider === "custom") {
    if (!connection.baseUrl) throw new Error("A custom provider connection is missing its base URL");
    return createOpenAICompatibleAdapter({ providerId: "custom", baseUrl: connection.baseUrl });
  }
  return getAdapter(connection.provider);
}

/** Whether a connection's provider can actually serve AI calls (custom = needs its stored base URL). */
export function isConnectionProviderUsable(provider: ProviderId, baseUrl: string | null): boolean {
  return provider === "custom" ? Boolean(baseUrl) : isProviderSupported(provider);
}

/** Test hook: replace an adapter with a fake (or pass null to restore). Never used by application code. */
export function setAdapterOverride(id: ProviderId, adapter: AIProviderAdapter | null): void {
  if (adapter) overrides.set(id, adapter);
  else overrides.delete(id);
}
