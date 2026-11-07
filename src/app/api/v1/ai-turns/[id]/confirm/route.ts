import { confirmTurnRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody } from "@/lib/http/handler";
import { hashRequest, requireIdempotencyKey } from "@/lib/http/idempotency";
import { successEnvelope } from "@/lib/http/envelope";
import { confirmTurn } from "@/lib/services/confirm";
import { runIdempotent } from "@/lib/services/idempotency";

export const dynamic = "force-dynamic";

export const POST = authed<{ id: string }>(async ({ userId, traceId, request, params }) => {
  const turnId = parseIdParam(params.id);
  const key = requireIdempotencyKey(request);
  const input = await parseJsonBody(request, confirmTurnRequestSchema);
  const stored = await runIdempotent(userId, key, hashRequest({ turnId, input }), async () => ({
    status: 200,
    body: successEnvelope(await confirmTurn(userId, turnId, input), "Proposals decided"),
  }));
  // The stored body is the complete envelope, so a replay is exactly what the first call returned.
  return Response.json(stored.body, { status: stored.status, headers: { "x-request-id": traceId, "idempotent-replayed": String(stored.replayed) } });
});
