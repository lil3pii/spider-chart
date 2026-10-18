import { listEntriesQuerySchema } from "@/contracts";
import { authed, parseIdParam, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { listEntries } from "@/lib/services/entries";

export const dynamic = "force-dynamic";

export const GET = authed<{ id: string }>(async ({ userId, traceId, request, params }) => {
  const query = parseQuery(request, listEntriesQuerySchema);
  return ok(await listEntries(userId, parseIdParam(params.id), query), { traceId });
});
