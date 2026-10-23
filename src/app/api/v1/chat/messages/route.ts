import { sendMessageRequestSchema } from "@/contracts";
import { authed, enforceRateLimit, parseJsonBody } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { sendMessage } from "@/lib/services/chat";

export const dynamic = "force-dynamic";

export const POST = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, sendMessageRequestSchema);
  enforceRateLimit(`chat:${userId}`, 20, 60_000);
  const { status, body } = await sendMessage(userId, input);
  return ok(body, { traceId, status });
});
