import { paginationQuerySchema } from "@/contracts";
import { authed, parseIdParam, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { listMessages } from "@/lib/services/chat";

export const dynamic = "force-dynamic";

export const GET = authed<{ id: string }>(async ({ userId, traceId, request, params }) =>
  ok(await listMessages(userId, parseIdParam(params.id), parseQuery(request, paginationQuerySchema)), { traceId }),
);
