import { updateConnectionRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody } from "@/lib/http/handler";
import { noContent, ok } from "@/lib/http/respond";
import { deleteConnection, updateConnection } from "@/lib/services/connections";

export const dynamic = "force-dynamic";

type Params = { id: string };

export const PATCH = authed<Params>(async ({ userId, traceId, request, params }) => {
  const id = parseIdParam(params.id);
  const input = await parseJsonBody(request, updateConnectionRequestSchema);
  return ok(await updateConnection(userId, id, input), { traceId, message: "Connection updated" });
});

export const DELETE = authed<Params>(async ({ userId, traceId, params }) => {
  await deleteConnection(userId, parseIdParam(params.id));
  return noContent(traceId);
});
