import { createConnectionRequestSchema, listConnectionsQuerySchema } from "@/contracts";
import { authed, parseJsonBody, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { createConnection, listConnections } from "@/lib/services/connections";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId, request }) =>
  ok(await listConnections(userId, parseQuery(request, listConnectionsQuerySchema)), { traceId }),
);

// The key is accepted here and only here (and on replace); the response never contains it.
export const POST = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, createConnectionRequestSchema);
  return ok(await createConnection(userId, input), { traceId, status: 201, message: "Connection created" });
});
