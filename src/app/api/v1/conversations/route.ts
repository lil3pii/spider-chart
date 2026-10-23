import { createConversationRequestSchema, paginationQuerySchema } from "@/contracts";
import { authed, parseJsonBody, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { createConversation, listConversations } from "@/lib/services/chat";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId, request }) => ok(await listConversations(userId, parseQuery(request, paginationQuerySchema)), { traceId }));

export const POST = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, createConversationRequestSchema);
  return ok(await createConversation(userId, input.title), { traceId, status: 201, message: "Conversation created" });
});
