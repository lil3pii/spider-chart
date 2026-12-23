import { createDailyTaskRequestSchema, dailyTaskQuerySchema } from "@/contracts";
import { authed, parseJsonBody, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { createTask, listTasks } from "@/lib/services/tasks";

export const dynamic = "force-dynamic";

/** Tasks of one day: `GET /api/v1/tasks?date=YYYY-MM-DD`. */
export const GET = authed(async ({ userId, traceId, request }) => {
  const { date } = parseQuery(request, dailyTaskQuerySchema);
  return ok({ date, items: await listTasks(userId, date) }, { traceId });
});

/** Adds a task to a day. The checkbox appears in the UI once this returns; nothing is scored. */
export const POST = authed(async ({ userId, traceId, request }) => {
  const input = await parseJsonBody(request, createDailyTaskRequestSchema);
  return ok(await createTask(userId, input), { traceId, status: 201, message: "Task created" });
});
