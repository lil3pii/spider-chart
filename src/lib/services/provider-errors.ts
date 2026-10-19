import type { AdapterError } from "@/lib/ai/errors";
import { HttpError } from "@/lib/http/errors";

/** Maps the closed adapter error set to the API error catalogue. The detail carries only the closed code. */
export function adapterErrorToHttp(error: AdapterError): HttpError {
  if (error.code === "rate_limited") return new HttpError("rate-limited", "rate_limited", undefined, error.retryAfterSeconds ?? 30);
  if (error.code === "timeout") return new HttpError("provider-timeout", "timeout");
  return new HttpError("provider-error", error.code);
}
