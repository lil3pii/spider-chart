import { listMemoryQuerySchema, memoryItemInputSchema } from "@/contracts";
import { authed, parseJsonBody, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { createMemory, listMemory } from "@/lib/services/memory";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId, request }) => ok(await listMemory(userId, parseQuery(request, listMemoryQuerySchema)), { traceId }));

export const POST = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, memoryItemInputSchema);
  return ok(await createMemory(userId, input), { traceId, status: 201, message: "Memory item created" });
});
