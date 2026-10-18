// Rebuilds a field's DailySnapshot rows from its confirmed score entries (docs/SCORING_RULES.md section 4).
// Snapshots are a derived cache: the cap makes them sequential, so every rebuild starts from the first observation.
import { getDb } from "@/lib/db/client";
import { buildTrendSnapshots, dayScore, RULES_VERSION, type Observation } from "@/lib/scoring";
import { dateOnly, toLocalDateString } from "@/lib/time";

export async function rebuildFieldSnapshots(userId: string, fieldId: string): Promise<number> {
  const db = getDb();
  const entries = await db.scoreEntry.findMany({
    where: { userId, fieldId, status: "confirmed", computedScore: { not: null } },
    select: { localDate: true, computedScore: true },
  });

  const byDay = new Map<string, number[]>();
  for (const entry of entries) {
    const day = toLocalDateString(entry.localDate);
    byDay.set(day, [...(byDay.get(day) ?? []), entry.computedScore as number]);
  }
  const observations: Observation[] = [...byDay].map(([localDate, scores]) => ({ localDate, score: dayScore(scores) as number }));
  const snapshots = buildTrendSnapshots(observations);

  await db.$transaction(async (tx) => {
    await tx.dailySnapshot.deleteMany({ where: { userId, fieldId } });
    if (snapshots.length > 0) {
      await tx.dailySnapshot.createMany({
        data: snapshots.map((s) => ({
          fieldId,
          userId,
          localDate: dateOnly(s.localDate),
          trendScore: s.trend,
          rawTrendScore: s.raw,
          confidence: s.confidence,
          rulesVersion: RULES_VERSION,
          observationCount: s.observationCount,
        })),
      });
    }
  });
  return snapshots.length;
}
