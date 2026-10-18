import { radarQuerySchema } from "@/contracts";
import { authed, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { getRadar } from "@/lib/services/radar";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId, request }) => {
  const query = parseQuery(request, radarQuerySchema);
  return ok(await getRadar(userId, query), { traceId });
});
