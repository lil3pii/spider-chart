import { checkDatabase } from "@/lib/db/health";
import { fail, ok, resolveTraceId } from "@/lib/http/respond";
import { t } from "@/lib/i18n/t";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const traceId = resolveTraceId(request);
  const databaseUp = await checkDatabase();
  if (!databaseUp) return fail("service-unavailable", traceId, t("health.dbUnavailable"));
  return ok({ ok: true, db: "up" as const }, { traceId });
}
