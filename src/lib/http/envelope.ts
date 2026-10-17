// Pure envelope construction (no framework imports) so it can be unit tested.
// Shape is defined by apiSuccessSchema / apiFailureSchema in src/contracts/common.ts;
// the generic payload type cannot be inferred from the non-generic schema, so it is spelled out here
// and verified against the schemas in tests/unit/envelope.test.ts.
import type { ApiError } from "@/contracts/common";

export type ErrorType = ApiError["type"];

export type SuccessEnvelope<T> = { status: true; message: string; data: T; error: null };
export type FailureEnvelope = { status: false; message: string; data: null; error: ApiError };

export const ERROR_STATUS: Record<ErrorType, number> = {
  "validation-error": 400,
  unauthorized: 401,
  forbidden: 403,
  "not-found": 404,
  conflict: 409,
  "idempotency-conflict": 409,
  "rate-limited": 429,
  "provider-error": 502,
  "provider-timeout": 504,
  "service-unavailable": 503,
  "internal-error": 500,
};

const ERROR_MESSAGE: Record<ErrorType, string> = {
  "validation-error": "Validation Error",
  unauthorized: "Unauthorized",
  forbidden: "Forbidden",
  "not-found": "Resource Not Found",
  conflict: "Conflict",
  "idempotency-conflict": "Idempotency Conflict",
  "rate-limited": "Too Many Requests",
  "provider-error": "Provider Error",
  "provider-timeout": "Provider Timeout",
  "service-unavailable": "Service Unavailable",
  "internal-error": "Internal Server Error",
};

export function successEnvelope<T>(data: T, message = "OK"): SuccessEnvelope<T> {
  return { status: true, message, data, error: null };
}

export function failureEnvelope(
  type: ErrorType,
  detail: string,
  traceId: string,
  errors?: ApiError["errors"],
): FailureEnvelope {
  const error: ApiError = errors ? { type, detail, traceId, errors } : { type, detail, traceId };
  return { status: false, message: ERROR_MESSAGE[type], data: null, error };
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** Accepts a client-provided X-Request-Id only if it is short and made of safe characters. */
export function sanitizeRequestId(raw: string | null | undefined): string | null {
  return raw && REQUEST_ID_PATTERN.test(raw) ? raw : null;
}
