import { trendQuerySchema } from "@/contracts";
import { authed, parseIdParam, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { getTrend } from "@/lib/services/history";

export const dynamic = "force-dynamic";

export const GET = authed<{ id: string }>(async ({ userId, traceId, request, params }) => {
  const query = parseQuery(request, trendQuerySchema);
  return ok(await getTrend(userId, parseIdParam(params.id), query), { traceId });
});
