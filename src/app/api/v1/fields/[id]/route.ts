import { FIELD_INCLUDES, deleteFieldQuerySchema, getFieldQuerySchema, parseIncludes, updateFieldRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody, parseQuery } from "@/lib/http/handler";
import { noContent, ok } from "@/lib/http/respond";
import { HttpError } from "@/lib/http/errors";
import { deleteField, getFieldDetail, updateField } from "@/lib/services/fields";

export const dynamic = "force-dynamic";

type Params = { id: string };

export const GET = authed<Params>(async ({ userId, traceId, request, params }) => {
  const { include } = parseQuery(request, getFieldQuerySchema);
  let includes: string[];
  try {
    includes = parseIncludes(include, FIELD_INCLUDES);
  } catch {
    throw new HttpError("validation-error", "Unsupported include", [{ field: "include", message: `Allowed: ${FIELD_INCLUDES.join(", ")}`, code: "UNSUPPORTED_INCLUDE" }]);
  }
  return ok(await getFieldDetail(userId, parseIdParam(params.id), includes), { traceId });
});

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
