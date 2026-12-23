// All scoring constants in one place. Rules: docs/SCORING_RULES.md (scoring-v1).
// Changing any value requires a new RULES_VERSION and a fixtures update.
export const RULES_VERSION = "scoring-v2";

export const SCORE_MAX = 10;
export const HALF_LIFE_DAYS = 7;
export const WINDOW_DAYS = 60;
export const STALE_DAYS = 14;
export const CONFIDENCE_FULL_WEIGHT = 3;
/** Daily score ceiling at difficulty 1 (as a fraction of SCORE_MAX); difficulty 10 reaches 1.0. */
export const DIFFICULTY_FLOOR = 0.8;
export const PARTIAL_BUCKETS = [0.25, 0.5, 0.75] as const;
export const DEFAULT_SELF_WEIGHT = 0.4;
export const IMPORTANCE_MIN = 0.5;
export const IMPORTANCE_MAX = 2;
/** Owner decision OQ-01: one observation can lower the stored trend by at most this many points. */
export const MAX_DAILY_DROP = 1.5;
/**
 * Neutral baseline of the chart scale (owner decision, scoring-v2). A field with no data sits here;
 * a good day moves the line above it and a bad day moves it below, so the chart always has room to
 * show movement in both directions.
 */
export const NEUTRAL_BASELINE = 5;
/**
 * How much decayed evidence a field needs before its trend reads at full strength (scoring-v2).
 * Implemented as a weight, not a count: one fresh day weighs 1, so a single good day moves the line by
 * only a fifth of the available range and the field needs about this many days to reach its real level.
 * Set to 0 to disable the settling rule.
 */
export const SETTLING_DAYS: number = 5;
