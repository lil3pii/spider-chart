import { reorderFieldsRequestSchema } from "@/contracts";
import { authed, parseJsonBody } from "@/lib/http/handler";
import { noContent } from "@/lib/http/respond";
import { moveFields } from "@/lib/services/fields";

export const dynamic = "force-dynamic";

export const POST = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, reorderFieldsRequestSchema);
  await moveFields(userId, input.items);
  return noContent(traceId);
});
