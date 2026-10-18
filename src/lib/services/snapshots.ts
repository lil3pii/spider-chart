// Rebuilds a field's DailySnapshot rows from its confirmed score entries (docs/SCORING_RULES.md section 4).
// Snapshots are a derived cache: the drop cap makes them sequential, so every rebuild starts from the first observation.
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { buildTrendSnapshots, dayScore, RULES_VERSION, type Observation } from "@/lib/scoring";
import { dateOnly, toLocalDateString } from "@/lib/time";

type Client = Prisma.TransactionClient;

/** Day observations for a field: the highest confirmed score of each day. */
export async function loadDailyObservations(client: Client, userId: string, fieldId: string): Promise<Observation[]> {
  const entries = await client.scoreEntry.findMany({
    where: { userId, fieldId, status: "confirmed", computedScore: { not: null } },
    select: { localDate: true, computedScore: true },
  });
  const byDay = new Map<string, number[]>();
  for (const entry of entries) {
    const day = toLocalDateString(entry.localDate);
    byDay.set(day, [...(byDay.get(day) ?? []), entry.computedScore as number]);
  }
  return [...byDay].map(([localDate, scores]) => ({ localDate, score: dayScore(scores) as number }));
}

/** Rebuild inside an existing transaction (used by the activity pipeline so entries and snapshots commit together). */
export async function rebuildFieldSnapshotsIn(client: Client, userId: string, fieldId: string): Promise<number> {
  const snapshots = buildTrendSnapshots(await loadDailyObservations(client, userId, fieldId));
  await client.dailySnapshot.deleteMany({ where: { userId, fieldId } });
  if (snapshots.length > 0) {
    await client.dailySnapshot.createMany({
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
  return snapshots.length;
}

export function rebuildFieldSnapshots(userId: string, fieldId: string): Promise<number> {
  return getDb().$transaction((tx) => rebuildFieldSnapshotsIn(tx, userId, fieldId));
}
