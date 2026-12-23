import { authed } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { updateSettings } from "@/lib/services/profile";

export const dynamic = "force-dynamic";

/**
 * Records that the guided tour was finished or dismissed. The timestamp is set server-side: the client
 * only says "I am done", never when, so a hosted clock or a crafted request cannot backdate the row.
 * Idempotent — finishing twice just moves the timestamp.
 */
export const POST = authed(async ({ userId, traceId }) => {
  const settings = await updateSettings(userId, { tourCompletedAt: new Date().toISOString() });
  return ok(settings, { traceId, message: "Tour completed" });
});
