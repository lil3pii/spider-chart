import { scoreActionRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { rejectEntry } from "@/lib/services/scores";

export const dynamic = "force-dynamic";

export const POST = authed<{ id: string }>(async ({ userId, traceId, request, params }) => {
  const id = parseIdParam(params.id);
  const input = await parseJsonBody(request, scoreActionRequestSchema);
  return ok(await rejectEntry(userId, id, input.reason), { traceId, message: "Score rejected" });
});
