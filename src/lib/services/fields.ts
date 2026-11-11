// Field hierarchy use cases (REQ-NST-01, REQ-SCR-02). Every query is scoped by userId (threat T1).
import type { Field, FieldDetail, CreateFieldRequest, UpdateFieldRequest } from "@/contracts/fields";
import { FIELD_DEFAULTS, FIELD_LIMITS, scheduleSchema } from "@/contracts/fields";
import { Prisma, type Field as FieldRow } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/errors";
import { paletteColor } from "@/lib/fields/palette";
import { applyMoves, descendantIds, type Move } from "@/lib/fields/tree";
import { HttpError } from "@/lib/http/errors";
import { isAccessibleOnSurfaces } from "@/lib/theme/appearance";
import type { Paginated } from "@/contracts/common";
import type { z } from "zod";
import type { fieldSchema } from "@/contracts/fields";

type FieldDto = z.infer<typeof fieldSchema>;

const NAME_CONFLICT = "A field with this name already exists at this level";

function jsonOrDbNull(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null || value === undefined ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

export function toFieldDto(row: FieldRow): Field {
  const schedule = scheduleSchema.safeParse(row.schedule);
  return {
    id: row.id,
    parentId: row.parentId,
    depth: row.depth,
    sortOrder: row.sortOrder,
    name: row.name,
    description: row.description,
    color: row.color,
    difficulty: row.difficulty,
    importanceWeight: row.importanceWeight,
    selfWeight: row.selfWeight,
    goalText: row.goalText,
    schedule: schedule.success ? schedule.data : null,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function requireField(userId: string, id: string): Promise<FieldRow> {
  const row = await getDb().field.findFirst({ where: { id, userId } });
  if (!row) throw new HttpError("not-found", "Field not found");
  return row;
}

export async function listFields(
  userId: string,
  query: { page: number; limit: number; parentId?: string | undefined; includeArchived: boolean },
): Promise<Paginated<typeof fieldSchema>> {
  const where = {
    userId,
    ...(query.includeArchived ? {} : { archivedAt: null }),
    ...(query.parentId ? { parentId: query.parentId } : {}),
  };
  const [rows, total] = await Promise.all([
    getDb().field.findMany({
      where,
      orderBy: [{ depth: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    getDb().field.count({ where }),
  ]);
  return {
    items: rows.map(toFieldDto) as FieldDto[],
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export async function getField(userId: string, id: string): Promise<Field> {
  return toFieldDto(await requireField(userId, id));
}

/** A field with the relations requested through `?include=` (whitelisted by the route). */
export async function getFieldDetail(userId: string, id: string, includes: readonly string[]): Promise<FieldDetail> {
  const row = await requireField(userId, id);
  const detail: FieldDetail = toFieldDto(row);
  if (includes.includes("children")) {
    const kids = await getDb().field.findMany({ where: { userId, parentId: id, archivedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
    detail.children = kids.map(toFieldDto);
  }
  if (includes.includes("settingsHistory")) {
    const revisions = await getDb().fieldSettingsRevision.findMany({ where: { userId, fieldId: id }, orderBy: { changedAt: "desc" }, take: 50 });
    detail.settingsHistory = revisions.map((r) => ({
      id: r.id,
      changedAt: r.changedAt.toISOString(),
      before: (r.before ?? {}) as Record<string, unknown>,
      after: (r.after ?? {}) as Record<string, unknown>,
    }));
  }
  return detail;
}

async function assertNameFree(userId: string, parentId: string | null, name: string, exceptId?: string) {
  const clash = await getDb().field.findFirst({
    where: { userId, parentId, archivedAt: null, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new HttpError("conflict", NAME_CONFLICT);
}

export async function createField(userId: string, input: CreateFieldRequest): Promise<Field> {
  assertColorReadable(input.color);
  const db = getDb();
  const parentId = input.parentId ?? null;

  const active = await db.field.count({ where: { userId, archivedAt: null } });
  if (active >= FIELD_LIMITS.maxFieldsPerUser) {
    throw new HttpError("conflict", `Field limit reached (${FIELD_LIMITS.maxFieldsPerUser})`);
  }

  let depth = 0;
  if (parentId !== null) {
    const parent = await db.field.findFirst({ where: { id: parentId, userId, archivedAt: null } });
    if (!parent) throw new HttpError("validation-error", "Parent field not found", [{ field: "parentId", message: "Parent field not found", code: "NOT_FOUND" }]);
    depth = parent.depth + 1;
    if (depth > FIELD_LIMITS.maxDepth) {
      throw new HttpError("validation-error", "Maximum nesting depth reached", [{ field: "parentId", message: `Fields can be nested at most ${FIELD_LIMITS.maxDepth} levels deep`, code: "TOO_DEEP" }]);
    }
  }

  await assertNameFree(userId, parentId, input.name);
  const everCreated = await db.field.count({ where: { userId } });
  const lastSibling = await db.field.aggregate({ where: { userId, parentId }, _max: { sortOrder: true } });

  try {
    const row = await db.field.create({
      data: {
        userId,
        parentId,
        depth,
        sortOrder: (lastSibling._max.sortOrder ?? -1) + 1,
        name: input.name,
        description: input.description ?? null,
        color: input.color ?? paletteColor(everCreated),
        difficulty: input.difficulty ?? FIELD_DEFAULTS.difficulty,
        importanceWeight: input.importanceWeight ?? FIELD_DEFAULTS.importanceWeight,
        selfWeight: input.selfWeight ?? null,
        goalText: input.goalText ?? null,
        schedule: jsonOrDbNull(input.schedule),
      },
    });
    return toFieldDto(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError("conflict", NAME_CONFLICT);
    throw error;
  }
}

/** Settings that change how a field is scored; changes are recorded so past scores stay explainable. */
const TRACKED = ["difficulty", "importanceWeight", "selfWeight", "goalText", "schedule"] as const;

/** Custom field colors must stay readable on the light and the dark surface (WCAG 1.4.11, Phase 8). */
function assertColorReadable(color: string | undefined): void {
  if (color !== undefined && !isAccessibleOnSurfaces(color.toLowerCase())) {
    throw new HttpError("validation-error", `Color ${color} is not readable on both theme surfaces`, [
      { field: "color", message: "Pick a color with at least 3:1 contrast on the light and the dark surface", code: "COLOR_UNREADABLE" },
    ]);
  }
}

export async function updateField(userId: string, id: string, input: UpdateFieldRequest): Promise<Field> {
  assertColorReadable(input.color);
  const current = await requireField(userId, id);
  if (current.archivedAt) throw new HttpError("conflict", "An archived field cannot be edited");
  if (input.parentId !== undefined && input.parentId !== current.parentId) {
    throw new HttpError("validation-error", "Use the reorder endpoint to move a field", [{ field: "parentId", message: "Moving fields is done with POST /fields/reorder", code: "USE_REORDER" }]);
  }
  if (input.name !== undefined && input.name.toLowerCase() !== current.name.toLowerCase()) {
    await assertNameFree(userId, current.parentId, input.name, id);
  }

  const data: Prisma.FieldUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.description !== undefined) data.description = input.description;
  if (input.color !== undefined) data.color = input.color;
  if (input.difficulty !== undefined) data.difficulty = input.difficulty;
  if (input.importanceWeight !== undefined) data.importanceWeight = input.importanceWeight;
  if (input.selfWeight !== undefined) data.selfWeight = input.selfWeight;
  if (input.goalText !== undefined) data.goalText = input.goalText;
  if (input.schedule !== undefined) data.schedule = jsonOrDbNull(input.schedule);

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const key of TRACKED) {
    if (input[key] === undefined) continue;
    const previous = current[key] ?? null;
    const next = input[key] ?? null;
    if (JSON.stringify(previous) !== JSON.stringify(next)) {
      before[key] = previous;
      after[key] = next;
    }
  }

  try {
    const row = await getDb().$transaction(async (tx) => {
      const updated = await tx.field.update({ where: { id }, data });
      if (Object.keys(after).length > 0) {
        await tx.fieldSettingsRevision.create({
          data: { userId, fieldId: id, before: before as Prisma.InputJsonValue, after: after as Prisma.InputJsonValue },
        });
      }
      return updated;
    });
    return toFieldDto(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError("conflict", NAME_CONFLICT);
    throw error;
  }
}

export async function deleteField(
  userId: string,
  id: string,
  options: { mode: "archive" | "delete"; confirmHistoryLoss: boolean },
): Promise<void> {
  await requireField(userId, id);
  const db = getDb();
  const all = await db.field.findMany({ where: { userId }, select: { id: true, parentId: true, depth: true, sortOrder: true, name: true } });
  const subtree = [id, ...descendantIds(all, id)];

  if (options.mode === "archive") {
    await db.field.updateMany({ where: { userId, id: { in: subtree }, archivedAt: null }, data: { archivedAt: new Date() } });
    return;
  }

  const entries = await db.scoreEntry.count({ where: { userId, fieldId: { in: subtree } } });
  if (entries > 0 && !options.confirmHistoryLoss) {
    throw new HttpError("conflict", "This field has score history. Archive it, or confirm permanent deletion with confirmHistoryLoss=true");
  }

  const depthOf = new Map(all.map((f) => [f.id, f.depth]));
  const levels = [...new Set(subtree.map((fieldId) => depthOf.get(fieldId) ?? 0))].sort((a, b) => b - a);
  await db.$transaction(async (tx) => {
    await tx.scoreEntry.deleteMany({ where: { userId, fieldId: { in: subtree } } });
    // Children first: the parent foreign key does not cascade (NoAction), so order matters.
    for (const level of levels) {
      const ids = subtree.filter((fieldId) => (depthOf.get(fieldId) ?? 0) === level);
      await tx.field.deleteMany({ where: { userId, id: { in: ids } } });
    }
  });
}

export async function moveFields(userId: string, moves: readonly Move[]): Promise<void> {
  const db = getDb();
  const rows = await db.field.findMany({ where: { userId, archivedAt: null }, select: { id: true, parentId: true, depth: true, sortOrder: true, name: true } });
  const result = applyMoves(rows, moves, FIELD_LIMITS.maxDepth);
  if (!result.ok) {
    const message = {
      unknown_field: "A field in the request does not exist",
      unknown_parent: "A target parent does not exist or is archived",
      cycle: "A field cannot be moved under itself or its own descendant",
      too_deep: `Fields can be nested at most ${FIELD_LIMITS.maxDepth} levels deep`,
    }[result.reason];
    throw new HttpError("validation-error", message, [{ field: "items", message, code: result.reason.toUpperCase() }]);
  }

  try {
    await db.$transaction(async (tx) => {
      for (const move of moves) {
        await tx.field.update({ where: { id: move.id }, data: { parentId: move.parentId, sortOrder: move.sortOrder } });
      }
      for (const row of rows) {
        const depth = result.depths.get(row.id);
        if (depth !== undefined && depth !== row.depth) await tx.field.update({ where: { id: row.id }, data: { depth } });
      }
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError("conflict", NAME_CONFLICT);
    throw error;
  }
}
