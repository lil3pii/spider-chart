import type { z } from "zod";
import { getSessionUserFromRequest } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { HttpError, validationError } from "./errors";
import { isAllowedOrigin } from "./origin";
import { fail, resolveTraceId } from "./respond";

export type AuthedContext = { userId: string; traceId: string; request: Request };

/**
 * Wraps a route handler: trace id, origin check, authentication, uniform error mapping.
 * Unknown errors become `internal-error` with a generic message; details stay in server logs under the trace id.
 */
export function authed(handler: (context: AuthedContext) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    const traceId = resolveTraceId(request);
    try {
      const originOk = isAllowedOrigin({
        method: request.method,
        origin: request.headers.get("origin"),
        secFetchSite: request.headers.get("sec-fetch-site"),
        allowedOrigin: new URL(getEnv().APP_BASE_URL).origin,
      });
      if (!originOk) return fail("forbidden", traceId, "Cross-origin request rejected");

      const user = await getSessionUserFromRequest(request);
      if (!user) return fail("unauthorized", traceId, "Authentication required");

      return await handler({ userId: user.id, traceId, request });
    } catch (error) {
      if (error instanceof HttpError) return fail(error.type, traceId, error.message, error.fieldErrors);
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
