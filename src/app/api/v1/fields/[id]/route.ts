import { deleteFieldQuerySchema, updateFieldRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody, parseQuery } from "@/lib/http/handler";
import { noContent, ok } from "@/lib/http/respond";
import { deleteField, getField, updateField } from "@/lib/services/fields";

export const dynamic = "force-dynamic";

type Params = { id: string };

export const GET = authed<Params>(async ({ userId, traceId, params }) =>
  ok(await getField(userId, parseIdParam(params.id)), { traceId }),
);

export const PATCH = authed<Params>(async ({ userId, traceId, request, params }) => {
  const id = parseIdParam(params.id);
  const input = await parseJsonBody(request, updateFieldRequestSchema);
  return ok(await updateField(userId, id, input), { traceId, message: "Field updated" });
});

export const DELETE = authed<Params>(async ({ userId, traceId, request, params }) => {
  const id = parseIdParam(params.id);
  const query = parseQuery(request, deleteFieldQuerySchema);
  await deleteField(userId, id, query);
  return noContent(traceId);
});
