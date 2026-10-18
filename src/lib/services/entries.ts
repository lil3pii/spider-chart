import type { Paginated } from "@/contracts/common";
import type { ScoreEntry, scoreEntrySchema } from "@/contracts/scoring";
import type { ScoreEntry as ScoreEntryRow } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http/errors";
import { toLocalDateString } from "@/lib/time";

export function toEntryDto(row: ScoreEntryRow): ScoreEntry {
  return {
    id: row.id,
    fieldId: row.fieldId,
    activityEventId: row.activityEventId,
    localDate: toLocalDateString(row.localDate),
    completion: row.completion,
    partialRatio: row.partialRatio === 0.25 || row.partialRatio === 0.5 || row.partialRatio === 0.75 ? row.partialRatio : null,
    expectation: row.expectation,
    excuseCategory: row.excuseCategory,
    difficultyApplied: row.difficultyApplied,
    computedScore: row.computedScore,
    rulesVersion: row.rulesVersion,
    status: row.status,
    reasoning: row.reasoning,
    evidence: Array.isArray(row.evidence) ? row.evidence.filter((e): e is string => typeof e === "string") : [],
    confidence: row.confidence,
    supersedesId: row.supersedesId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function assertFieldOwned(userId: string, fieldId: string): Promise<void> {
  const found = await getDb().field.findFirst({ where: { id: fieldId, userId }, select: { id: true } });
  if (!found) throw new HttpError("not-found", "Field not found");
}

export async function listEntries(
  userId: string,
  fieldId: string,
  query: { page: number; limit: number; status?: ScoreEntry["status"] | undefined },
): Promise<Paginated<typeof scoreEntrySchema>> {
  await assertFieldOwned(userId, fieldId);
  const where = { userId, fieldId, ...(query.status ? { status: query.status } : {}) };
  const [rows, total] = await Promise.all([
    getDb().scoreEntry.findMany({ where, orderBy: [{ localDate: "desc" }, { createdAt: "desc" }], skip: (query.page - 1) * query.limit, take: query.limit }),
    getDb().scoreEntry.count({ where }),
  ]);
  return { items: rows.map(toEntryDto), total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) };
}
