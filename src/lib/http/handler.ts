import type { z } from "zod";
import { idSchema } from "@/contracts/common";
import { getSessionUserFromRequest } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { HttpError, validationError } from "./errors";
import { isAllowedOrigin } from "./origin";

/**
 * The origin the browser actually addressed: built from the Host header, not from configuration. Behind a
 * proxy the forwarded protocol wins, because the browser saw HTTPS even though the hop here is plain HTTP.
 */
function requestOrigin(request: Request): string | null {
  const host = request.headers.get("host");
  if (!host) return null;
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const protocol = forwarded === "https" || forwarded === "http" ? forwarded : new URL(request.url).protocol.replace(":", "");
  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return null;
  }
}
import { rateLimiter } from "./rate-limit";
import { fail, resolveTraceId } from "./respond";

export type AuthedContext<P = Record<string, never>> = { userId: string; traceId: string; request: Request; params: P };

/**
 * Wraps a route handler: trace id, origin check, authentication, uniform error mapping.
 * Unknown errors become `internal-error` with a generic message; details stay in server logs under the trace id.
 */
export function authed<P = Record<string, never>>(handler: (context: AuthedContext<P>) => Promise<Response>) {
  return async (request: Request, routeContext?: { params: Promise<P> }): Promise<Response> => {
    const traceId = resolveTraceId(request);
    try {
      const originOk = isAllowedOrigin({
        method: request.method,
        origin: request.headers.get("origin"),
        secFetchSite: request.headers.get("sec-fetch-site"),
        allowedOrigin: new URL(getEnv().APP_BASE_URL).origin,
        requestOrigin: requestOrigin(request),
      });
      if (!originOk) return fail("forbidden", traceId, "Cross-origin request rejected");

      const user = await getSessionUserFromRequest(request);
      if (!user) return fail("unauthorized", traceId, "Authentication required");

      const params = routeContext ? await routeContext.params : ({} as P);
      return await handler({ userId: user.id, traceId, request, params });
    } catch (error) {
      if (error instanceof HttpError) return fail(error.type, traceId, error.message, error.fieldErrors, error.retryAfterSeconds);
      console.error(`Unhandled error traceId=${traceId} name=${error instanceof Error ? error.name : "unknown"}`);
      return fail("internal-error", traceId, "Unexpected error");
    }
  };
}

/** Parses and validates a JSON body; throws HttpError(validation-error) on any problem. */
export async function parseJsonBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new HttpError("validation-error", "Request body must be valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw validationError(parsed.error);
  return parsed.data;
}

/** Validates the query string with a Zod schema; throws HttpError(validation-error) on any problem. */
export function parseQuery<S extends z.ZodType>(request: Request, schema: S): z.infer<S> {
  const raw = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw validationError(parsed.error);
  return parsed.data;
}

/** A malformed id can never match a row, so it is a plain 404 (no existence leak, no database error). */
export function parseIdParam(raw: string): string {
  if (!idSchema.safeParse(raw).success) throw new HttpError("not-found", "Resource not found");
  return raw;
}

/** Throws a `rate-limited` HttpError (with Retry-After) when `key` exceeded `limit` requests per window. */
export function enforceRateLimit(key: string, limit: number, windowMs: number): void {
  const result = rateLimiter.check(key, limit, windowMs);
  if (!result.allowed) throw new HttpError("rate-limited", "Too many requests, try again later", undefined, result.retryAfterSeconds);
}
