// Confirming AI proposals (REQ-CHAT-02, REQ-SCR-01, REQ-ERR-01). One transaction does everything:
//  1. lock the analysis row, so two confirmations can never interleave
//  2. check that every decided proposal exists and is still pending
//  3. re-plan each accepted proposal with the field's CURRENT difficulty and schedule (the preview may be stale)
//  4. create or merge one ActivityEvent per activity and day
//  5. write the ScoreEntry rows (superseding earlier live entries for the same activity and field)
//  6. rebuild the affected fields' snapshots (parent rollups are derived on read)
//  7. mark every proposal accepted or rejected, and write an audit event
// If any step fails nothing is written. Memory suggestions were stored as pending items when the message was analysed.
import type { z } from "zod";
import type { confirmTurnRequestSchema, confirmTurnResponseSchema } from "@/contracts/chat";
import { scheduleSchema } from "@/contracts/fields";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { deriveExpectation, type ExpectationField } from "@/lib/fields/expectation";
import { HttpError } from "@/lib/http/errors";
import { planAssessment } from "@/lib/scoring";
import { dateOnly } from "@/lib/time";
import { activityFingerprint } from "./activities";
import { writeEntries, type EntryPlan } from "./entry-writer";
import { toEntryDto } from "./entries";
import { rebuildFieldSnapshotsIn } from "./snapshots";
import { activityDescriptions, storedTurnSchema, type StoredTurn } from "./stored-turn";

export type ConfirmTurnRequest = z.infer<typeof confirmTurnRequestSchema>;
export type ConfirmTurnResponse = z.infer<typeof confirmTurnResponseSchema>;
type Skipped = ConfirmTurnResponse["skipped"][number];

const decisionError = (message: string, code: string, field: string) => new HttpError("validation-error", message, [{ field, message, code }]);

export async function confirmTurn(userId: string, turnId: string, input: ConfirmTurnRequest): Promise<ConfirmTurnResponse> {
  const db = getDb();
  const owned = await db.aiTurn.findFirst({ where: { id: turnId, userId }, select: { id: true } });
  if (!owned) throw new HttpError("not-found", "Analysis not found");

  // Archived fields stay in the list: a schedule on an archived parent still defines expectation for its children.
  const rows = await db.field.findMany({ where: { userId } });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const expectationFields: ExpectationField[] = rows.map((row) => {
    const schedule = scheduleSchema.safeParse(row.schedule);
    return { id: row.id, parentId: row.parentId, schedule: schedule.success ? schedule.data : null };
  });

  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AiTurn" WHERE id = ${turnId}::uuid FOR UPDATE`;
    const turn = await tx.aiTurn.findUniqueOrThrow({ where: { id: turnId } });
    const parsed = storedTurnSchema.safeParse(turn.result);
    if (!parsed.success || turn.validationStatus === "invalid") throw new HttpError("conflict", "This analysis has no proposals to confirm");
    const stored: StoredTurn = parsed.data;
    const proposals = new Map(stored.proposals.map((p) => [p.proposalId, p]));

    const accepted = [...new Set(input.acceptedProposalIds)];
    const rejected = [...new Set(input.rejectedProposalIds)];
    for (const [ids, field] of [[accepted, "acceptedProposalIds"], [rejected, "rejectedProposalIds"]] as const) {
      for (const id of ids) {
        const proposal = proposals.get(id);
        if (!proposal) throw decisionError("A proposal does not belong to this analysis", "NOT_FOUND", field);
        if (proposal.decision !== "pending") throw new HttpError("conflict", "A proposal was already decided", [{ field, message: "Already decided", code: "ALREADY_DECIDED" }]);
      }
    }

    const skipped: Skipped[] = [];
    const planned: { activityKey: string; localDate: string; plan: EntryPlan }[] = [];
    for (const id of accepted) {
      const proposal = proposals.get(id)!;
      const field = byId.get(proposal.fieldId);
      if (!field || field.archivedAt) {
        skipped.push({ proposalId: id, reason: "field_unavailable" });
        continue;
      }
      const expectation = deriveExpectation(field.id, expectationFields, proposal.localDate);
      const outcome = planAssessment({
        difficulty: field.difficulty,
        expectation,
        assessment: { completion: proposal.completion, partialRatio: proposal.partialRatio ?? undefined, excuseCategory: proposal.excuseCategory ?? undefined },
        // The user pressed Accept on this assessment, so it is their statement: an explicit miss counts even
        // with no schedule. Without this the same proposal that passed in buildProposals was silently
        // dropped here, which is the second half of "the AI never gives a negative score".
        source: "user",
      });
      if (outcome.kind === "skip") {
        skipped.push({ proposalId: id, reason: outcome.reason });
        continue;
      }
      if (outcome.kind === "invalid") {
        skipped.push({ proposalId: id, reason: "not_excusable" });
        continue;
      }
      planned.push({
        activityKey: proposal.activityKey,
        localDate: proposal.localDate,
        plan: {
          fieldId: field.id, difficulty: field.difficulty, completion: outcome.completion, partialRatio: outcome.partialRatio, expectation,
          excuseCategory: proposal.excuseCategory, status: outcome.status, score: outcome.score,
          reasoning: proposal.reasoning, evidence: proposal.evidence, confidence: proposal.confidence,
        },
      });
    }

    const descriptions = activityDescriptions(stored);
    const groups = new Map<string, { activityKey: string; localDate: string; plans: EntryPlan[] }>();
    for (const item of planned) {
      const key = `${item.activityKey}|${item.localDate}`;
      const group = groups.get(key) ?? { activityKey: item.activityKey, localDate: item.localDate, plans: [] };
      group.plans.push(item.plan);
      groups.set(key, group);
    }

    const entries: Awaited<ReturnType<typeof writeEntries>> = [];
    for (const group of groups.values()) {
      const fingerprint = activityFingerprint(userId, group.localDate, `ai:${group.activityKey}`);
      const description = (descriptions.get(group.activityKey) ?? group.activityKey).slice(0, 300);
      const event = await tx.activityEvent.upsert({
        where: { userId_fingerprint: { userId, fingerprint } },
        update: { description, status: "confirmed" },
        create: { userId, messageId: turn.messageId, localDate: dateOnly(group.localDate), occurredAt: new Date(), description, fingerprint, status: "confirmed", source: "ai" },
      });
      entries.push(...(await writeEntries(tx, { userId, eventId: event.id, localDate: dateOnly(group.localDate), plans: group.plans })));
    }

    const affected = [...new Set(entries.map((e) => e.fieldId))];
    for (const fieldId of affected) await rebuildFieldSnapshotsIn(tx, userId, fieldId);

    const skippedIds = new Set(skipped.map((s) => s.proposalId));
    const decisions = new Map<string, "accepted" | "rejected">();
    for (const id of accepted) decisions.set(id, skippedIds.has(id) ? "rejected" : "accepted");
    for (const id of rejected) decisions.set(id, "rejected");
    const next: StoredTurn = { ...stored, proposals: stored.proposals.map((p) => (decisions.has(p.proposalId) ? { ...p, decision: decisions.get(p.proposalId) ?? "pending" } : p)) };
    await tx.aiTurn.update({ where: { id: turnId }, data: { result: next as unknown as Prisma.InputJsonValue } });
    await tx.auditEvent.create({
      data: { actorId: userId, action: "turn.confirmed", entityType: "AiTurn", entityId: turnId, metadata: { accepted: accepted.length - skipped.length, rejected: rejected.length, skipped: skipped.length } },
    });

    return { entries: entries.map(toEntryDto), affectedFieldIds: affected, skipped };
  });
}
