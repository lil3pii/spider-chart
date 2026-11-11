// The only place that knows which providers have an adapter. Services and components never branch on provider names.
import type { AIProviderAdapter, ProviderId } from "@/contracts/providers";
import { createOpenRouterAdapter } from "./openrouter";
import { createOpenAIAdapter } from "./openai";

const builtIn: Partial<Record<ProviderId, AIProviderAdapter>> = { openrouter: createOpenRouterAdapter(), openai: createOpenAIAdapter() };
const overrides = new Map<ProviderId, AIProviderAdapter>();

/** Providers a user can connect today. Others in the contract enum are planned (docs/API_PROVIDERS.md section 2). */
export function supportedProviders(): ProviderId[] {
  return (Object.keys(builtIn) as ProviderId[]).filter((id) => builtIn[id] !== undefined);
}

export function isProviderSupported(id: ProviderId): boolean {
  return overrides.has(id) || builtIn[id] !== undefined;
}

export function getAdapter(id: ProviderId): AIProviderAdapter {
  const adapter = overrides.get(id) ?? builtIn[id];
  if (!adapter) throw new Error(`No adapter for provider ${id}`);
  return adapter;
}

/** Test hook: replace an adapter with a fake (or pass null to restore). Never used by application code. */
export function setAdapterOverride(id: ProviderId, adapter: AIProviderAdapter | null): void {
  if (adapter) overrides.set(id, adapter);
  else overrides.delete(id);
}
