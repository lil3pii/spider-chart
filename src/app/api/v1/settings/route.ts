import { updateSettingsRequestSchema } from "@/contracts";
import { authed, parseJsonBody } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { getSettings, updateSettings } from "@/lib/services/profile";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId }) => ok(await getSettings(userId), { traceId }));

export const PATCH = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, updateSettingsRequestSchema);
  return ok(await updateSettings(userId, input), { traceId, message: "Settings updated" });
});
