import { authed, parseIdParam } from "@/lib/http/handler";
import { noContent } from "@/lib/http/respond";
import { deleteConversation } from "@/lib/services/chat";

export const dynamic = "force-dynamic";

export const DELETE = authed<{ id: string }>(async ({ userId, traceId, params }) => {
  await deleteConversation(userId, parseIdParam(params.id));
  return noContent(traceId);
});
