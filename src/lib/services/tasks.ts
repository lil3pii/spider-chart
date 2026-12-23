// Daily tasks service: one user-owned to-do list per calendar day. Unscored; never touches the radar.
import type { DailyTask } from "@/contracts/tasks";
import type { DailyTask as DailyTaskRow } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http/errors";
import { dateOnly, toLocalDateString } from "@/lib/time";

function toTaskDto(row: DailyTaskRow): DailyTask {
  return {
    id: row.id,
    localDate: toLocalDateString(row.localDate),
    title: row.title,
    done: row.done,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Tasks of one day, oldest first, so ticking one does not reorder the list under the user's finger. */
export async function listTasks(userId: string, date: string): Promise<DailyTask[]> {
  const rows = await getDb().dailyTask.findMany({
    where: { userId, localDate: dateOnly(date) },
    orderBy: [{ createdAt: "asc" }],
  });
  return rows.map(toTaskDto);
}

export async function createTask(userId: string, input: { localDate: string; title: string }): Promise<DailyTask> {
  const row = await getDb().dailyTask.create({
    data: { userId, localDate: dateOnly(input.localDate), title: input.title },
  });
  return toTaskDto(row);
}

async function requireTask(userId: string, id: string): Promise<DailyTaskRow> {
  const row = await getDb().dailyTask.findFirst({ where: { id, userId } });
  if (!row) throw new HttpError("not-found", "Task not found");
  return row;
}

export async function updateTask(
  userId: string,
  id: string,
  input: { title?: string | undefined; done?: boolean | undefined; localDate?: string | undefined },
): Promise<DailyTask> {
  const existing = await requireTask(userId, id);
  // completedAt only moves when the tick actually changes state, so re-sending the same value is a no-op.
  const toggled = input.done !== undefined && input.done !== existing.done;
  const row = await getDb().dailyTask.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.localDate !== undefined ? { localDate: dateOnly(input.localDate) } : {}),
      ...(toggled ? { done: input.done, completedAt: input.done ? new Date() : null } : {}),
    },
  });
  return toTaskDto(row);
}

export async function deleteTask(userId: string, id: string): Promise<void> {
  await requireTask(userId, id);
  await getDb().dailyTask.delete({ where: { id } });
}
