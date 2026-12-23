import { updateDailyTaskRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody } from "@/lib/http/handler";
import { noContent, ok } from "@/lib/http/respond";
import { deleteTask, updateTask } from "@/lib/services/tasks";

export const dynamic = "force-dynamic";

type Params = { id: string };

/** Ticks a task done (or back), renames it, or moves it to another day. */
export const PATCH = authed<Params>(async ({ userId, traceId, request, params }) => {
  const input = await parseJsonBody(request, updateDailyTaskRequestSchema);
  return ok(await updateTask(userId, parseIdParam(params.id), input), { traceId, message: "Task updated" });
});

export const DELETE = authed<Params>(async ({ userId, traceId, params }) => {
  await deleteTask(userId, parseIdParam(params.id));
  return noContent(traceId);
});
