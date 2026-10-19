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
] as const;

export type ProviderErrorCode = (typeof PROVIDER_ERROR_CODES)[number];

/** Fixed, key-free messages. Raw provider text is never forwarded (it can echo secrets or prompts). */
export const ERROR_MESSAGES: Record<ProviderErrorCode, string> = {
  invalid_key: "The provider rejected the API key",
  rate_limited: "The provider rate limit was reached",
  model_unavailable: "The selected model is not available",
  timeout: "The provider did not answer in time",
  provider_error: "The provider returned an error",
  bad_request: "The provider rejected the request",
  network_error: "The provider could not be reached",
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
