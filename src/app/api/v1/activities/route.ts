import { manualActivityRequestSchema } from "@/contracts";
import { authed, parseJsonBody } from "@/lib/http/handler";
import { hashRequest, requireIdempotencyKey } from "@/lib/http/idempotency";
import { logManualActivity } from "@/lib/services/activities";
import { runIdempotent } from "@/lib/services/idempotency";
import { successEnvelope } from "@/lib/http/envelope";

export const dynamic = "force-dynamic";

export const POST = authed(async ({ userId, traceId, request }) => {
  const key = requireIdempotencyKey(request);
  const input = await parseJsonBody(request, manualActivityRequestSchema);
  const stored = await runIdempotent(userId, key, hashRequest(input), async () => ({
    status: 201,
    body: successEnvelope(await logManualActivity(userId, input), "Activity recorded"),
  }));
  // The stored body is the complete envelope, so a replay is byte-for-byte what the first call returned.
  return Response.json(stored.body, { status: stored.status, headers: { "x-request-id": traceId, "idempotent-replayed": String(stored.replayed) } });
});

