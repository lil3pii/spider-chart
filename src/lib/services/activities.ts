// Manual activity logging (Phase 4, decision C-02). Uses exactly the scoring core and tables the AI path will use.
// Rules: docs/SCORING_RULES.md sections 2, 3 and 7.
import { createHash } from "node:crypto";
import { scheduleSchema } from "@/contracts/fields";
import type { ActivityResult, ManualActivityRequest, ScoreEntry } from "@/contracts/scoring";
import { EXCUSING_CATEGORIES } from "@/contracts/scoring";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { deriveExpectation, type ExpectationField } from "@/lib/fields/expectation";
import { HttpError } from "@/lib/http/errors";
import { RULES_VERSION, entryScore } from "@/lib/scoring";
import { dateOnly, localDateInZone } from "@/lib/time";
import { toEntryDto } from "./entries";
import { rebuildFieldSnapshotsIn } from "./snapshots";

type Skipped = ActivityResult["skipped"][number];

type Plan = {
  fieldId: string;
  difficulty: number;
  completion: "complete" | "partial" | "missed" | "excused";
  partialRatio: number | null;
  expectation: "scheduled" | "planned_rest" | "none";
  excuseCategory: ManualActivityRequest["items"][number]["excuseCategory"] | null;
  status: "confirmed" | "excused";
  score: number | null;
  reasoning: string;
};

const isExcusing = (category: string | undefined | null) => (EXCUSING_CATEGORIES as readonly string[]).includes(category ?? "");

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

    if (item.completion === "unknown") return void skipped.push({ fieldId: field.id, reason: "unknown" });

    if (item.completion === "complete" || item.completion === "partial") {
      const partialRatio = item.completion === "partial" ? (item.partialRatio ?? null) : null;
      const score = entryScore({ difficulty: field.difficulty, completion: item.completion, ...(partialRatio !== null ? { partialRatio } : {}) });
      return void plans.push({ ...base, completion: item.completion, partialRatio, status: "confirmed", score });
    }

    if (item.completion === "excused" && !isExcusing(item.excuseCategory)) {
      throw new HttpError("validation-error", "An excused miss needs illness, injury or emergency", [{ field: `items.${index}.excuseCategory`, message: "Only illness, injury or emergency can excuse a miss", code: "NOT_EXCUSABLE" }]);
    }
    // missed or excused: only counts when something was actually expected.
    if (expectation === "planned_rest") return void skipped.push({ fieldId: field.id, reason: "planned_rest" });
    if (expectation === "none") return void skipped.push({ fieldId: field.id, reason: "no_expectation" });
    if (isExcusing(item.excuseCategory)) return void plans.push({ ...base, completion: "excused", partialRatio: null, status: "excused", score: null });
    plans.push({ ...base, completion: "missed", partialRatio: null, status: "confirmed", score: entryScore({ difficulty: field.difficulty, completion: "missed" }) });
  });

  if (plans.length === 0) {
    throw new HttpError("validation-error", "None of the items could be recorded", skipped.map((s, i) => ({ field: `items.${i}`, message: `Skipped: ${s.reason}`, code: s.reason.toUpperCase() })));
  }

  const fingerprint = activityFingerprint(userId, input.localDate, input.description);
  const day = dateOnly(input.localDate);

  const entries = await db.$transaction(async (tx) => {
    const event = await tx.activityEvent.upsert({
      where: { userId_fingerprint: { userId, fingerprint } },
      update: { description: input.description, status: "confirmed" },
      create: { userId, localDate: day, occurredAt: new Date(), description: input.description, fingerprint, status: "confirmed", source: "manual" },
    });

    const created = [];
    for (const plan of plans) {
      const live = await tx.scoreEntry.findFirst({ where: { activityEventId: event.id, fieldId: plan.fieldId, status: { notIn: ["rejected", "superseded"] } } });
      if (live) await tx.scoreEntry.update({ where: { id: live.id }, data: { status: "superseded" } });
      created.push(
        await tx.scoreEntry.create({
          data: {
            userId, fieldId: plan.fieldId, activityEventId: event.id, localDate: day, completion: plan.completion,
            partialRatio: plan.partialRatio, expectation: plan.expectation, excuseCategory: plan.excuseCategory,
            difficultyApplied: plan.difficulty, computedScore: plan.score, rulesVersion: RULES_VERSION, status: plan.status,
            reasoning: plan.reasoning, evidence: [input.description] as Prisma.InputJsonValue, confidence: 1, supersedesId: live?.id ?? null,
          },
        }),
      );
    }

    for (const fieldId of new Set(plans.map((p) => p.fieldId))) await rebuildFieldSnapshotsIn(tx, userId, fieldId);
    await tx.auditEvent.create({ data: { actorId: userId, action: "activity.logged", entityType: "ActivityEvent", entityId: event.id, metadata: { entries: created.length, skipped: skipped.length } } });
    return created;
  });

  const dtos: ScoreEntry[] = entries.map(toEntryDto);
  return { activityEventId: entries[0]?.activityEventId ?? "", entries: dtos, affectedFieldIds: [...new Set(dtos.map((e) => e.fieldId))], skipped };
}
