import { authed, parseIdParam } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { traceEntry } from "@/lib/services/scores";

export const dynamic = "force-dynamic";

export const GET = authed<{ id: string }>(async ({ userId, traceId, params }) => ok(await traceEntry(userId, parseIdParam(params.id)), { traceId }));
