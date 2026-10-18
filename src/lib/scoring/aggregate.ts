import { startOfMonth, startOfWeek } from "./dates";

export type Granularity = "day" | "week" | "month";

export type SnapshotLike = { localDate: string; trend: number; confidence: number };
export type DailyObservation = { localDate: string; score: number };

export type AggregatedPoint = {
  /** First day of the period (the day itself for "day"). */
  localDate: string;
  /** Trend at the last snapshot inside the period. */
  trendScore: number;
  /** Mean of the daily observations inside the period; null when there are none. */
  dailyScore: number | null;
  confidence: number;
};

export function periodStart(localDate: string, granularity: Granularity): string {
  if (granularity === "week") return startOfWeek(localDate);
  if (granularity === "month") return startOfMonth(localDate);
  return localDate;
}

/**
 * Groups snapshots and daily observations into periods. Periods without any snapshot are absent
 * (a gap, never a zero point). Input order does not matter; output is ascending by period start.
 */
export function aggregateTrend(
  snapshots: readonly SnapshotLike[],
  daily: readonly DailyObservation[],
  granularity: Granularity,
): AggregatedPoint[] {
  const sorted = [...snapshots].sort((a, b) => (a.localDate < b.localDate ? -1 : a.localDate > b.localDate ? 1 : 0));
  const lastInPeriod = new Map<string, SnapshotLike>();
  for (const snapshot of sorted) lastInPeriod.set(periodStart(snapshot.localDate, granularity), snapshot);

  const dailyByPeriod = new Map<string, number[]>();
  for (const observation of daily) {
    const key = periodStart(observation.localDate, granularity);
    dailyByPeriod.set(key, [...(dailyByPeriod.get(key) ?? []), observation.score]);
  }

  return [...lastInPeriod.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([localDate, snapshot]) => {
      const scores = dailyByPeriod.get(localDate) ?? [];
      return {
        localDate,
        trendScore: snapshot.trend,
        dailyScore: scores.length === 0 ? null : scores.reduce((sum, s) => sum + s, 0) / scores.length,
        confidence: snapshot.confidence,
      };
    });
}
