// The single place that writes ScoreEntry rows (manual logging, confirmed AI proposals, corrections).
// A new entry supersedes the live entry for the same activity and field, so history is kept and the database's
// "one live entry per activity and field" rule is never violated.
import type { Prisma, ScoreEntry } from "@/generated/prisma/client";
import { RULES_VERSION } from "@/lib/scoring";

export type EntryPlan = {
  fieldId: string;
  /** Difficulty used for this computation; stored so later difficulty changes never rewrite the score. */
  difficulty: number;
  completion: "complete" | "partial" | "missed" | "excused";
  partialRatio: number | null;
  expectation: "scheduled" | "planned_rest" | "none";
  excuseCategory: "illness" | "injury" | "emergency" | "fatigue" | "other" | null;
  status: "confirmed" | "excused";
  score: number | null;
  reasoning: string;
  evidence: string[];
  confidence: number;
};

export async function writeEntries(
  tx: Prisma.TransactionClient,
  args: { userId: string; eventId: string; localDate: Date; plans: readonly EntryPlan[] },
): Promise<ScoreEntry[]> {
  const created: ScoreEntry[] = [];
  for (const plan of args.plans) {
    const live = await tx.scoreEntry.findFirst({
      where: { activityEventId: args.eventId, fieldId: plan.fieldId, status: { notIn: ["rejected", "superseded"] } },
    });
    if (live) await tx.scoreEntry.update({ where: { id: live.id }, data: { status: "superseded" } });
    created.push(
      await tx.scoreEntry.create({
        data: {
          userId: args.userId,
          fieldId: plan.fieldId,
          activityEventId: args.eventId,
          localDate: args.localDate,
          completion: plan.completion,
          partialRatio: plan.partialRatio,
          expectation: plan.expectation,
          excuseCategory: plan.excuseCategory,
          difficultyApplied: plan.difficulty,
          computedScore: plan.score,
          rulesVersion: RULES_VERSION,
          status: plan.status,
          reasoning: plan.reasoning.slice(0, 600),
          evidence: plan.evidence as Prisma.InputJsonValue,
          confidence: plan.confidence,
          supersedesId: live?.id ?? null,
        },
      }),
    );
  }
  return created;
}
