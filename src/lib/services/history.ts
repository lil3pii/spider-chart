// Read models for the field detail panel: trend over a range, and settings history. Values come from stored snapshots.
import type { TrendResponse } from "@/contracts/scoring";
import { getDb } from "@/lib/db/client";
import { aggregateTrend, type Granularity } from "@/lib/scoring";
import { dateOnly, localDateInZone, toLocalDateString } from "@/lib/time";
import { assertFieldOwned } from "./entries";
import { loadDailyObservations } from "./snapshots";

const KIND_BY_KEY = { difficulty: "difficulty", goalText: "goal", importanceWeight: "importance", schedule: "schedule" } as const;

export async function getTrend(
  userId: string,
  fieldId: string,
  query: { from: string; to: string; granularity: Granularity },
): Promise<TrendResponse> {
  await assertFieldOwned(userId, fieldId);
  const db = getDb();

  const [snapshotRows, observations, revisions, profile] = await Promise.all([
    db.dailySnapshot.findMany({
      where: { userId, fieldId, localDate: { gte: dateOnly(query.from), lte: dateOnly(query.to) } },
      orderBy: { localDate: "asc" },
    }),
    db.$transaction((tx) => loadDailyObservations(tx, userId, fieldId)),
    db.fieldSettingsRevision.findMany({ where: { userId, fieldId }, orderBy: { changedAt: "asc" } }),
    db.userProfile.findUnique({ where: { userId }, select: { timezone: true } }),
  ]);
  const timeZone = profile?.timezone ?? "UTC";

  const snapshots = snapshotRows.map((row) => ({ localDate: toLocalDateString(row.localDate), trend: row.trendScore, confidence: row.confidence }));
  const daily = observations.filter((o) => o.localDate >= query.from && o.localDate <= query.to);
  const points = aggregateTrend(snapshots, daily, query.granularity);

  const settingsChanges = revisions.flatMap((revision) => {
    const localDate = localDateInZone(revision.changedAt, timeZone);
    if (localDate < query.from || localDate > query.to) return [];
    const after = revision.after as Record<string, unknown>;
    return Object.keys(after).flatMap((key) => (key in KIND_BY_KEY ? [{ localDate, kind: KIND_BY_KEY[key as keyof typeof KIND_BY_KEY] }] : []));
  });

  return { fieldId, granularity: query.granularity, points, settingsChanges };
}
