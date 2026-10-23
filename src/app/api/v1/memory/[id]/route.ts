import { updateMemoryRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody } from "@/lib/http/handler";
import { noContent, ok } from "@/lib/http/respond";
import { deleteMemory, updateMemory } from "@/lib/services/memory";

export const dynamic = "force-dynamic";

type Params = { id: string };

export const PATCH = authed<Params>(async ({ userId, traceId, request, params }) => {
  const id = parseIdParam(params.id);
  const input = await parseJsonBody(request, updateMemoryRequestSchema);
  return ok(await updateMemory(userId, id, input), { traceId, message: "Memory item updated" });
});

export const DELETE = authed<Params>(async ({ userId, traceId, params }) => {
  await deleteMemory(userId, parseIdParam(params.id));
  return noContent(traceId);
});
