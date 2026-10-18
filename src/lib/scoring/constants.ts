// All scoring constants in one place. Rules: docs/SCORING_RULES.md (scoring-v1).
// Changing any value requires a new RULES_VERSION and a fixtures update.
export const RULES_VERSION = "scoring-v1";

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
