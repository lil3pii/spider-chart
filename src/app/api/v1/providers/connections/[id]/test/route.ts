import { authed, enforceRateLimit, parseIdParam } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { testConnection } from "@/lib/services/connections";

export const dynamic = "force-dynamic";

export const POST = authed<{ id: string }>(async ({ userId, traceId, params }) => {
  const id = parseIdParam(params.id);
  enforceRateLimit(`provider-test:${userId}`, 6, 60_000);
  return ok(await testConnection(userId, id), { traceId });
});
