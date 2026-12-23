import {
  CONFIDENCE_FULL_WEIGHT,
  HALF_LIFE_DAYS,
  MAX_DAILY_DROP,
  NEUTRAL_BASELINE,
  SCORE_MAX,
  SETTLING_DAYS,
  STALE_DAYS,
  WINDOW_DAYS,
} from "./constants";
import { daysBetween } from "./dates";

export type Observation = { localDate: string; score: number };

export type TrendSnapshot = {
  localDate: string;
  /** Stored trend: 5 plus the damped balance after the daily-drop cap. Always within 0..SCORE_MAX. */
  trend: number;
  /** The damped balance before the drop cap. */
  raw: number;
  /** Evidence confidence of this day: how much weighted history stands behind the number (0..1). */
  confidence: number;
  capped: boolean;
  /** The balance sits at the top of the scale (nothing left to gain without a bigger ceiling). */
  atCeiling: boolean;
  /** Observations inside the window that contributed. */
  observationCount: number;
};

/**
 * Signed strength of one observation relative to the neutral baseline, within -1..1.
 * A complete day at the field's own difficulty is the full positive surplus (+1 at difficulty 10,
 * about +0.78 at difficulty 5); a miss is the full negative surplus (-1). `entryScore` already
 * carries difficulty and partial effort, so this scales with both.
 */
function deltaOf(score: number): number {
  if (score > NEUTRAL_BASELINE) return (score - NEUTRAL_BASELINE) / (SCORE_MAX - NEUTRAL_BASELINE);
  if (score < NEUTRAL_BASELINE) return (score - NEUTRAL_BASELINE) / NEUTRAL_BASELINE;
  return 0;
}

/**
 * Damping of the balance by how much history stands behind it (the "settling" rule).
 *
 * One good day out of a month must not read as a month of progress. The damped balance therefore
 * multiplies the decayed average surplus by min(1, decayedWeight / SETTLING_WEIGHT): with a single
 * observation the line barely leaves 5, and it approaches the field's real level only after roughly
 * SETTLING_DAYS of observations. A perfect history still converges to the field's difficulty ceiling.
 */
function settling(weightSum: number): number {
  const full = SETTLING_DAYS === 0 ? 1 : Math.min(1, weightSum / SETTLING_DAYS);
  return full;
}

/**
 * Sequential trend snapshots, one per observation day (docs/SCORING_RULES.md section 4).
 * Input: at most one observation per local day (use dayScore to merge entries first).
 * The result depends on previous snapshots because of the accumulator and the drop cap, so after any
 * correction the series must be rebuilt from the earliest affected day forward.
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
    let weightedDelta = 0;
    let count = 0;
    for (let j = 0; j <= i; j++) {
      const past = sorted[j] as Observation;
      const age = daysBetween(past.localDate, current.localDate);
      if (age > WINDOW_DAYS) continue;
      const weight = 2 ** (-age / HALF_LIFE_DAYS);
      weightSum += weight;
      weightedDelta += weight * deltaOf(past.score);
      count += 1;
    }
    // The current day (age 0) is always inside the window, so weightSum is never zero here.
    const averageSurplus = weightedDelta / weightSum;
    const raw = Math.min(
      Math.max(NEUTRAL_BASELINE + averageSurplus * (SCORE_MAX - NEUTRAL_BASELINE) * settling(weightSum), 0),
      SCORE_MAX,
    );
    // Annotated: `previous` is assigned from `stored` below, which otherwise makes the inference circular.
    const stored: number = previous === null ? raw : Math.max(raw, previous - MAX_DAILY_DROP);
    snapshots.push({
      localDate: current.localDate,
      trend: stored,
      raw,
      confidence: Math.min(1, weightSum / CONFIDENCE_FULL_WEIGHT),
      capped: stored > raw + 1e-12,
      atCeiling: stored >= SCORE_MAX - 1e-9,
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

/**
 * Scale of the chart. It stays at SCORE_MAX while any axis has room, and opens up by whole steps
 * above it only once every drawn value is already pinned at the top — the chart "grows" only after
 * the field has genuinely filled the current ceiling.
 */
export type ScaleInfo = { max: number; atCeiling: boolean };

export function chartScale(values: readonly (number | null)[]): ScaleInfo {
  // A field with no data is drawn at the neutral baseline, so it neither hides nor pins the scale.
  const present = values.map((value) => (value === null ? NEUTRAL_BASELINE : value));
  if (present.length === 0) return { max: SCORE_MAX, atCeiling: false };
  const highest = Math.max(...present);
  const atCeiling = present.every((value) => value >= SCORE_MAX - 1e-9);
  if (!atCeiling) return { max: SCORE_MAX, atCeiling: false };
  return { max: Math.ceil(highest / SCORE_MAX) * SCORE_MAX + SCORE_MAX, atCeiling: true };
}
