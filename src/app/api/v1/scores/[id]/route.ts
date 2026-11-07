import { correctScoreRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { correctEntry } from "@/lib/services/scores";

export const dynamic = "force-dynamic";

export const PATCH = authed<{ id: string }>(async ({ userId, traceId, request, params }) => {
  const id = parseIdParam(params.id);
  const input = await parseJsonBody(request, correctScoreRequestSchema);
  return ok(await correctEntry(userId, id, input), { traceId, message: "Score corrected" });
});
