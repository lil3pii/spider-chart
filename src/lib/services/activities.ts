// Manual activity logging (Phase 4, decision C-02). Uses exactly the scoring core and tables the AI path will use.
// Rules: docs/SCORING_RULES.md sections 2, 3 and 7.
import { createHash } from "node:crypto";
import { scheduleSchema } from "@/contracts/fields";
import type { ActivityResult, ManualActivityRequest, ScoreEntry } from "@/contracts/scoring";
import { getDb } from "@/lib/db/client";
import { deriveExpectation, type ExpectationField } from "@/lib/fields/expectation";
import { HttpError } from "@/lib/http/errors";
import { planAssessment } from "@/lib/scoring";
import { dateOnly, localDateInZone } from "@/lib/time";
import { toEntryDto } from "./entries";
import { writeEntries } from "./entry-writer";
import { rebuildFieldSnapshotsIn } from "./snapshots";

type Skipped = ActivityResult["skipped"][number];

const nameOfSkippedField = (fieldId: string, rows: { id: string; name: string }[]): string => rows.find((row) => row.id === fieldId)?.name ?? "The field";

type Plan = {
  fieldId: string;
  difficulty: number;
  completion: "complete" | "partial" | "missed" | "excused";
  partialRatio: number | null;
  expectation: "scheduled" | "planned_rest" | "none";
  excuseCategory: NonNullable<ManualActivityRequest["items"][number]["excuseCategory"]> | null;
  status: "confirmed" | "excused";
  score: number | null;
  reasoning: string;
};

/** Same activity described the same day (ignoring case and spacing) is the same event. */
export function activityFingerprint(userId: string, localDate: string, description: string): string {
  const normalized = description.trim().toLowerCase().replace(/\s+/g, " ");
  return createHash("sha256").update(`${userId}|${localDate}|${normalized}`).digest("hex");
}

export async function logManualActivity(userId: string, input: ManualActivityRequest): Promise<ActivityResult> {
  const db = getDb();
  const profile = await db.userProfile.findUnique({ where: { userId }, select: { timezone: true } });
  const today = localDateInZone(new Date(), profile?.timezone ?? "UTC");
  if (input.localDate > today) {
    throw new HttpError("validation-error", "Activities cannot be logged for a future day", [{ field: "localDate", message: "This day has not happened yet", code: "FUTURE_DATE" }]);
  }

  const rows = await db.field.findMany({ where: { userId, archivedAt: null } });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const expectationFields: ExpectationField[] = rows.map((row) => {
    const schedule = scheduleSchema.safeParse(row.schedule);
    return { id: row.id, parentId: row.parentId, schedule: schedule.success ? schedule.data : null };
  });

  const seen = new Set<string>();
  const plans: Plan[] = [];
  const skipped: Skipped[] = [];
  input.items.forEach((item, index) => {
    const field = byId.get(item.fieldId);
    if (!field) throw new HttpError("validation-error", "A field in the request does not exist or is archived", [{ field: `items.${index}.fieldId`, message: "Field not found", code: "NOT_FOUND" }]);
    if (seen.has(item.fieldId)) throw new HttpError("validation-error", "A field appears more than once", [{ field: `items.${index}.fieldId`, message: "Duplicate field", code: "DUPLICATE" }]);
    seen.add(item.fieldId);

    const expectation = deriveExpectation(field.id, expectationFields, input.localDate);
    const base = { fieldId: field.id, difficulty: field.difficulty, expectation, excuseCategory: item.excuseCategory ?? null, reasoning: item.note?.trim() || "Entered manually by the user." };

    // The shared rules decide what this assessment becomes (the same function the AI pipeline uses).
    const outcome = planAssessment({
      difficulty: field.difficulty,
      expectation,
      assessment: { completion: item.completion, partialRatio: item.partialRatio, excuseCategory: item.excuseCategory },
      // Manual logging is the user's own statement, so an explicit miss counts without a schedule.
      source: "user",
    });
    if (outcome.kind === "skip") return void skipped.push({ fieldId: field.id, reason: outcome.reason });
    if (outcome.kind === "invalid") {
      throw new HttpError("validation-error", "An excused miss needs illness, injury or emergency", [{ field: `items.${index}.excuseCategory`, message: "Only illness, injury or emergency can excuse a miss", code: outcome.code }]);
    }
    plans.push({ ...base, completion: outcome.completion, partialRatio: outcome.partialRatio, status: outcome.status, score: outcome.score });
  });

  if (plans.length === 0) {
    // Human-readable explanations instead of raw reason codes (the UI shows this text verbatim).
    const explanations: Record<Skipped["reason"], string> = {
      unknown: "Not enough information was given to assess this field.",
      no_expectation: "Nothing was scheduled for this field that day, so a miss is not counted.",
      planned_rest: "That day was a planned rest day for this field, so a miss is not counted.",
    };
    throw new HttpError("validation-error", "None of the items could be recorded", skipped.map((s, i) => ({ field: `items.${i}`, message: `${nameOfSkippedField(s.fieldId, rows)}: ${explanations[s.reason]}`, code: s.reason.toUpperCase() })));
  }

  const fingerprint = activityFingerprint(userId, input.localDate, input.description);
  const day = dateOnly(input.localDate);

  const entries = await db.$transaction(async (tx) => {
    const event = await tx.activityEvent.upsert({
      where: { userId_fingerprint: { userId, fingerprint } },
      update: { description: input.description, status: "confirmed" },
      create: { userId, localDate: day, occurredAt: new Date(), description: input.description, fingerprint, status: "confirmed", source: "manual" },
    });

    const created = await writeEntries(tx, {
      userId,
      eventId: event.id,
      localDate: day,
      plans: plans.map((p) => ({ ...p, evidence: [input.description], confidence: 1 })),
    });

    for (const fieldId of new Set(plans.map((p) => p.fieldId))) await rebuildFieldSnapshotsIn(tx, userId, fieldId);
    await tx.auditEvent.create({ data: { actorId: userId, action: "activity.logged", entityType: "ActivityEvent", entityId: event.id, metadata: { entries: created.length, skipped: skipped.length } } });
    return created;
  });

  const dtos: ScoreEntry[] = entries.map(toEntryDto);
  return { activityEventId: entries[0]?.activityEventId ?? "", entries: dtos, affectedFieldIds: [...new Set(dtos.map((e) => e.fieldId))], skipped };
}
