import { listModelsQuerySchema } from "@/contracts";
import { authed, enforceRateLimit, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { listModels } from "@/lib/services/models";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId, request }) => {
  const query = parseQuery(request, listModelsQuerySchema);
  // Only an explicit refresh reaches the provider on demand, so only it is limited tightly.
  if (query.refresh) enforceRateLimit(`model-refresh:${userId}`, 6, 60_000);
  return ok(await listModels(userId, query), { traceId });
});
