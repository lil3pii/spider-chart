import {
  CONFIDENCE_FULL_WEIGHT,
  HALF_LIFE_DAYS,
  MAX_DAILY_DROP,
  SCORE_MAX,
  STALE_DAYS,
  WINDOW_DAYS,
} from "./constants";
import { daysBetween } from "./dates";

export type Observation = { localDate: string; score: number };

export type TrendSnapshot = {
  localDate: string;
  /** Stored trend: the raw trend after the daily-drop cap. */
  trend: number;
  /** Half-life weighted mean before the cap. */
  raw: number;
  confidence: number;
  capped: boolean;
  /** Observations inside the window that contributed. */
  observationCount: number;
};

/**
 * Sequential trend snapshots, one per observation day (docs/SCORING_RULES.md section 4).
 * Input: at most one observation per local day (use dayScore to merge entries first).
 * The result depends on previous snapshots because of the drop cap, so after any correction the series
 * must be rebuilt from the earliest affected day forward.
 */
export function buildTrendSnapshots(observations: readonly Observation[]): TrendSnapshot[] {
  for (const o of observations) {
    if (!(o.score >= 0 && o.score <= SCORE_MAX)) throw new RangeError(`score out of range: ${o.score}`);
  }
  const sorted = [...observations].sort((a, b) => (a.localDate < b.localDate ? -1 : a.localDate > b.localDate ? 1 : 0));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]?.localDate === sorted[i - 1]?.localDate) {
      throw new RangeError(`more than one observation on ${sorted[i]?.localDate}; merge with dayScore first`);
    }
  }

  const snapshots: TrendSnapshot[] = [];
  let previous: number | null = null;
  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i] as Observation;
    let weightSum = 0;
    let weighted = 0;
    let count = 0;
    for (let j = 0; j <= i; j++) {
      const past = sorted[j] as Observation;
      const age = daysBetween(past.localDate, current.localDate);
      if (age > WINDOW_DAYS) continue;
      const weight = 2 ** (-age / HALF_LIFE_DAYS);
      weightSum += weight;
      weighted += weight * past.score;
      count += 1;
    }
    const raw: number = weighted / weightSum; // the current day (age 0) is always inside the window
    // Annotated: `previous` is assigned from `stored` below, which otherwise makes the inference circular.
    const stored: number = previous === null ? raw : Math.max(raw, previous - MAX_DAILY_DROP);
    snapshots.push({
      localDate: current.localDate,
      trend: stored,
      raw,
      confidence: Math.min(1, weightSum / CONFIDENCE_FULL_WEIGHT),
      capped: stored > raw + 1e-12,
      observationCount: count,
    });
    previous = stored;
  }
  return snapshots;
}

export type TrendLookup = {
  snapshot: TrendSnapshot | null;
  /** Newest observation is older than STALE_DAYS; the number is unchanged but flagged. */
  stale: boolean;
  /** Newest observation is older than WINDOW_DAYS; the trend counts as "no data". */
  expired: boolean;
};

/** The trend as of a date: the latest snapshot at or before it. `snapshots` must be sorted ascending. */
export function trendAsOf(snapshots: readonly TrendSnapshot[], date: string): TrendLookup {
  let found: TrendSnapshot | null = null;
  for (const snapshot of snapshots) {
    if (snapshot.localDate <= date) found = snapshot;
    else break;
  }
  if (!found) return { snapshot: null, stale: false, expired: false };
  const age = daysBetween(found.localDate, date);
  return { snapshot: found, stale: age > STALE_DAYS, expired: age > WINDOW_DAYS };
}

/** The usable trend value, or null when there is no data (never a zero stand-in). */
export function effectiveTrend(lookup: TrendLookup): number | null {
  return lookup.snapshot && !lookup.expired ? lookup.snapshot.trend : null;
}
