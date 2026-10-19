// Pure error helpers (no framework imports) so they are unit testable.
import type { ZodError } from "zod";
import type { ApiError } from "@/contracts/common";
import type { ErrorType } from "./envelope";

export class HttpError extends Error {
  readonly type: ErrorType;
  readonly fieldErrors: ApiError["errors"] | undefined;
  /** Sent as the Retry-After header (rate-limited errors). */
  readonly retryAfterSeconds: number | undefined;

  constructor(type: ErrorType, detail: string, fieldErrors?: ApiError["errors"], retryAfterSeconds?: number) {
    super(detail);
    this.name = "HttpError";
    this.type = type;
    this.fieldErrors = fieldErrors;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Maps Zod issues to the contract's field errors. Messages come from our schemas, never from user input. */
export function zodToFieldErrors(error: ZodError): NonNullable<ApiError["errors"]> {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : "(root)",
    message: issue.message,
    code: issue.code,
  }));
}

export function validationError(error: ZodError): HttpError {
  return new HttpError("validation-error", "Request validation failed", zodToFieldErrors(error));
}
