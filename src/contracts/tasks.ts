// Daily tasks: a small, user-authored to-do list attached to one calendar day. Unscored — separate from
// fields and the radar — but owned by the user and validated with the same strict contracts as the rest.
import { z } from "zod";
import { idSchema, isoDateTimeSchema, localDateSchema } from "./common";

export const TASK_TITLE_MAX = 200;

export const dailyTaskSchema = z.strictObject({
  id: idSchema,
  localDate: localDateSchema,
  title: z.string().min(1).max(TASK_TITLE_MAX),
  done: z.boolean(),
  /** When the task was last ticked done; null while it is open. */
  completedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const dailyTaskListSchema = z.strictObject({
  date: localDateSchema,
  items: z.array(dailyTaskSchema),
});

/** `GET /api/v1/tasks?date=YYYY-MM-DD` — the list is always for one day. */
export const dailyTaskQuerySchema = z.object({ date: localDateSchema });

export const createDailyTaskRequestSchema = z.strictObject({
  localDate: localDateSchema,
  title: z.string().trim().min(1).max(TASK_TITLE_MAX),
});

export const updateDailyTaskRequestSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(TASK_TITLE_MAX).optional(),
    done: z.boolean().optional(),
    localDate: localDateSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: "At least one property is required" });

export type DailyTask = z.infer<typeof dailyTaskSchema>;
export type DailyTaskList = z.infer<typeof dailyTaskListSchema>;
export type CreateDailyTaskRequest = z.infer<typeof createDailyTaskRequestSchema>;
export type UpdateDailyTaskRequest = z.infer<typeof updateDailyTaskRequestSchema>;
