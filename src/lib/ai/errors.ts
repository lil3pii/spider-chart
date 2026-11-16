// Dependency-free so adapters and their tests do not need zod. The closed code set is mirrored by
// providerErrorCodeSchema in src/contracts/providers.ts (a unit test keeps the two lists equal).
export const PROVIDER_ERROR_CODES = [
  "invalid_key",
  "rate_limited",
  "model_unavailable",
  "timeout",
  "provider_error",
  "bad_request",
  "network_error",
  // Response-parsing classifications (decision D-77): precise outcomes for a 200 without usable
  // assistant text. They never carry provider text; reasoning fields are never the answer.
  "empty_content",
  "unsupported_content",
  "truncated_content",
  // D-82: distinguished provider failures — 403 permission/privacy restrictions and 402 credits
  // must never surface as a generic provider_error or an invalid-key message.
  "permission_denied",
  "insufficient_credits",
] as const;

export type ProviderErrorCode = (typeof PROVIDER_ERROR_CODES)[number];

/** The subset validateConnection can throw — exactly the DB enum and the connection contract (D-77/D-82).
 *  The three sendChat-only parsing codes are deliberately absent: they never describe a connection. */
export const CONNECTION_ERROR_CODES = [
  "invalid_key",
  "rate_limited",
  "model_unavailable",
  "timeout",
  "provider_error",
  "bad_request",
  "network_error",
  "permission_denied",
  "insufficient_credits",
] as const;

export type ConnectionErrorCode = (typeof CONNECTION_ERROR_CODES)[number];

const connectionCodes: readonly string[] = CONNECTION_ERROR_CODES;
/** Runtime guard keeping the connection-level surfaces (contract schema, DB enum) exact. */
export function isConnectionErrorCode(code: ProviderErrorCode): code is ConnectionErrorCode {
  return connectionCodes.includes(code);
}

/** Fixed, key-free messages. Raw provider text is never forwarded (it can echo secrets or prompts). */
export const ERROR_MESSAGES: Record<ProviderErrorCode, string> = {
  invalid_key: "The provider rejected the API key",
  rate_limited: "The provider rate limit was reached",
  model_unavailable: "The selected model is not available",
  timeout: "The provider did not answer in time",
  provider_error: "The provider returned an error",
  bad_request: "The provider rejected the request",
  network_error: "The provider could not be reached",
  empty_content: "The provider returned no message content",
  unsupported_content: "The provider returned an unsupported message content shape",
  truncated_content: "The provider stopped at the token limit before returning content",
  permission_denied: "The key was accepted, but this account or plan is not permitted to use it",
  insufficient_credits: "The provider account has insufficient credits or payment for this request",
};

/** The only error type adapters throw. */
export class AdapterError extends Error {
  readonly code: ProviderErrorCode;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | undefined;

  constructor(code: ProviderErrorCode, retryable: boolean, retryAfterSeconds?: number) {
    super(ERROR_MESSAGES[code]);
    this.name = "AdapterError";
    this.code = code;
    this.retryable = retryable;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
