// Reviewing recorded scores (REQ-SCR-08): correct, reject, flag, and trace. History is never mutated: a correction
// supersedes the old entry, a rejection marks it, and the affected field's snapshots are rebuilt in the same transaction.
import type { CorrectScoreRequest, ScoreEntry, ScoreTrace } from "@/contracts/scoring";
import { scheduleSchema } from "@/contracts/fields";
import type { ScoreEntry as EntryRow } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { deriveExpectation, type ExpectationField } from "@/lib/fields/expectation";
import { HttpError } from "@/lib/http/errors";
import { planAssessment, scoreFromAssessment } from "@/lib/scoring";
import { toLocalDateString } from "@/lib/time";
import { writeEntries } from "./entry-writer";
import { toEntryDto } from "./entries";
import { rebuildFieldSnapshotsIn } from "./snapshots";

const REVIEWABLE = ["confirmed", "flagged", "excused"] as const;

async function requireEntry(userId: string, id: string): Promise<EntryRow> {
  const row = await getDb().scoreEntry.findFirst({ where: { id, userId } });
  if (!row) throw new HttpError("not-found", "Score entry not found");
  return row;
}

const isReviewable = (row: EntryRow) => (REVIEWABLE as readonly string[]).includes(row.status);

const SKIP_MESSAGE = {
  unknown: ["UNKNOWN", "Choose what happened, or reject the score to remove it"],
  no_expectation: ["NO_EXPECTATION", "A miss only counts when the activity was expected that day"],
  planned_rest: ["PLANNED_REST", "That day was a planned rest day, so a miss does not count"],
} as const;

export async function correctEntry(userId: string, id: string, input: CorrectScoreRequest): Promise<ScoreEntry> {
  const entry = await requireEntry(userId, id);
  if (!isReviewable(entry)) throw new HttpError("conflict", "Only a recorded score can be corrected");
  const db = getDb();

  const rows = await db.field.findMany({ where: { userId } });
  const field = rows.find((r) => r.id === entry.fieldId);
  if (!field) throw new HttpError("not-found", "Field not found");
  const expectationFields: ExpectationField[] = rows.map((r) => {
    const schedule = scheduleSchema.safeParse(r.schedule);
    return { id: r.id, parentId: r.parentId, schedule: schedule.success ? schedule.data : null };
  });
  const expectation = deriveExpectation(field.id, expectationFields, toLocalDateString(entry.localDate));

  // Same rules as every other path; the field's current difficulty applies to the new entry and is stored on it.
  const outcome = planAssessment({ difficulty: field.difficulty, expectation, assessment: { completion: input.completion, partialRatio: input.partialRatio, excuseCategory: input.excuseCategory }, source: "user" });
  if (outcome.kind === "invalid") throw new HttpError("validation-error", "Only illness, injury or an emergency can excuse a miss", [{ field: "excuseCategory", message: "Not an excusing reason", code: outcome.code }]);
  if (outcome.kind === "skip") {
    const [code, message] = SKIP_MESSAGE[outcome.reason];
    throw new HttpError("validation-error", message, [{ field: "completion", message, code }]);
  }

  const created = await db.$transaction(async (tx) => {
    const [row] = await writeEntries(tx, {
      userId,
      eventId: entry.activityEventId,
      localDate: entry.localDate,
      plans: [{
        fieldId: field.id, difficulty: field.difficulty, completion: outcome.completion, partialRatio: outcome.partialRatio, expectation,
        excuseCategory: input.excuseCategory ?? null, status: outcome.status, score: outcome.score,
        reasoning: input.reason, evidence: ["Corrected by the user"], confidence: 1,
      }],
    });
    await rebuildFieldSnapshotsIn(tx, userId, field.id);
    await tx.auditEvent.create({ data: { actorId: userId, action: "score.corrected", entityType: "ScoreEntry", entityId: entry.id, metadata: { newEntryId: row?.id ?? null, from: entry.completion, to: outcome.completion } } });
    return row;
  });
  if (!created) throw new Error("correction produced no entry");
  return toEntryDto(created);
}

async function setStatus(userId: string, id: string, status: "rejected" | "flagged", allowed: readonly string[], action: string, reason?: string): Promise<ScoreEntry> {
  const entry = await requireEntry(userId, id);
  if (!allowed.includes(entry.status)) throw new HttpError("conflict", status === "rejected" ? "This score cannot be rejected" : "Only a confirmed score can be flagged");
  const updated = await getDb().$transaction(async (tx) => {
    const row = await tx.scoreEntry.update({ where: { id }, data: { status } });
    await rebuildFieldSnapshotsIn(tx, userId, entry.fieldId);
    await tx.auditEvent.create({ data: { actorId: userId, action, entityType: "ScoreEntry", entityId: id, metadata: { from: entry.status, ...(reason ? { reason: reason.slice(0, 500) } : {}) } } });
    return row;
  });
  return toEntryDto(updated);
}

/** Rejected scores stay in the history but no longer count. */
export const rejectEntry = (userId: string, id: string, reason?: string) => setStatus(userId, id, "rejected", REVIEWABLE, "score.rejected", reason);

/** A flagged score is under review: it stops counting until it is corrected or rejected. */
export const flagEntry = (userId: string, id: string, reason?: string) => setStatus(userId, id, "flagged", ["confirmed"], "score.flagged", reason);

/** Where a score came from, and proof it can be rebuilt from stored rows alone (REQ-DB-02). */
export async function traceEntry(userId: string, id: string): Promise<ScoreTrace> {
  const db = getDb();
  const entry = await requireEntry(userId, id);
  const event = await db.activityEvent.findFirstOrThrow({ where: { id: entry.activityEventId, userId } });
  const message = event.messageId ? await db.message.findFirst({ where: { id: event.messageId, userId } }) : null;

  const supersedes: string[] = [];
  let cursor = entry.supersedesId;
  while (cursor && supersedes.length < 25) {
    supersedes.push(cursor);
    const previous = await db.scoreEntry.findFirst({ where: { id: cursor, userId }, select: { supersedesId: true } });
    cursor = previous?.supersedesId ?? null;
  }

  const recomputed = scoreFromAssessment({
    difficulty: entry.difficultyApplied,
    completion: entry.completion,
    partialRatio: entry.partialRatio ?? undefined,
  });
  const matches = recomputed === null ? entry.computedScore === null : entry.computedScore !== null && Math.abs(recomputed - entry.computedScore) < 1e-9;
  return {
    entry: toEntryDto(entry),
    recomputedScore: recomputed,
    scoreMatches: matches,
    activity: { id: event.id, description: event.description, source: event.source, localDate: toLocalDateString(event.localDate) },
    message: message ? { id: message.id, content: message.content, createdAt: message.createdAt.toISOString() } : null,
    supersedes,
  };
}
