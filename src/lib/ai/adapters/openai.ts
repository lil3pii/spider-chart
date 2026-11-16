// Official OpenAI adapter (REQ-PRV-01, decision D-72) built on the generic OpenAI-compatible
// adapter (D-83). The API reference: https://platform.openai.com/docs/api-reference
//   GET  /models              Bearer-authenticated; validates a key and lists models
//   POST /chat/completions    chat; errors are {error:{message,type,code}} with 401/404/429/4xx/5xx
// The base URL is a constant: there is no user-supplied URL, so there is no SSRF surface (SECURITY.md T6).
// OpenAI does not report cost in the response: cost stays null here and the usage dashboard estimates
// it from the versioned price table (D-71).
import type { FetchLike } from "./openai-compatible";
import { createOpenAICompatibleAdapter } from "./openai-compatible";

export const OPENAI_BASE_URL = "https://api.openai.com/v1";

export type { FetchLike };
// D-82: 403 maps to permission_denied and 402 to insufficient_credits on every OpenAI-compatible provider.
export { mapCompatibleStatus as mapHttpStatus } from "./openai-compatible";

export function createOpenAIAdapter(options: { fetch?: FetchLike; now?: () => Date } = {}) {
  return createOpenAICompatibleAdapter({ tokenParam: "max_completion_tokens", providerId: "openai", baseUrl: OPENAI_BASE_URL, ...options });
}
