import { usageQuerySchema } from "@/contracts";
import { authed, enforceRateLimit, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { listUsageRecords } from "@/lib/services/usage";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId, request }) => {
  enforceRateLimit(`usage:${userId}`, 120, 60_000);
  const query = parseQuery(request, usageQuerySchema);
  return ok(await listUsageRecords(userId, query), { traceId });
});
