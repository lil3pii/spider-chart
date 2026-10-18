import { createFieldRequestSchema, listFieldsQuerySchema } from "@/contracts";
import { authed, parseJsonBody, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { createField, listFields } from "@/lib/services/fields";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId, request }) => {
  const query = parseQuery(request, listFieldsQuerySchema);
  return ok(await listFields(userId, query), { traceId });
});

export const POST = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, createFieldRequestSchema);
  return ok(await createField(userId, input), { traceId, status: 201, message: "Field created" });
});
