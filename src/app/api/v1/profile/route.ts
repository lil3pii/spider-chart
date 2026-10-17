import { updateProfileRequestSchema } from "@/contracts";
import { authed, parseJsonBody } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { getProfile, updateProfile } from "@/lib/services/profile";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ userId, traceId }) => ok(await getProfile(userId), { traceId }));

export const PATCH = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, updateProfileRequestSchema);
  return ok(await updateProfile(userId, input), { traceId, message: "Profile updated" });
});
