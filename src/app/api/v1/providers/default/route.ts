import { setDefaultModelRequestSchema } from "@/contracts";
import { authed, parseJsonBody } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { setDefault } from "@/lib/services/connections";

export const dynamic = "force-dynamic";

export const PUT = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, setDefaultModelRequestSchema);
  return ok(await setDefault(userId, input), { traceId, message: "Default model updated" });
});
