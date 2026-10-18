import { DIFFICULTY_FLOOR, PARTIAL_BUCKETS, SCORE_MAX } from "./constants";

export type ScoredCompletion = "complete" | "partial" | "missed";
export type Completion = ScoredCompletion | "unknown" | "excused";

export function assertDifficulty(difficulty: number): void {
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 10) {
    throw new RangeError(`difficulty must be an integer from 1 to 10, got ${difficulty}`);
  }
}

/** Fraction of SCORE_MAX that a fully completed day reaches: 0.80 at difficulty 1 up to 1.00 at difficulty 10. */
export function difficultyFactor(difficulty: number): number {
  assertDifficulty(difficulty);
  return DIFFICULTY_FLOOR + ((1 - DIFFICULTY_FLOOR) * (difficulty - 1)) / 9;
}

/** The highest daily score a field of this difficulty can produce. */
export function difficultyCeiling(difficulty: number): number {
  return SCORE_MAX * difficultyFactor(difficulty);
}

export function effort(completion: ScoredCompletion, partialRatio?: number): number {
  if (completion === "partial") {
    if (partialRatio === undefined || !(PARTIAL_BUCKETS as readonly number[]).includes(partialRatio)) {
      throw new RangeError(`partialRatio must be one of ${PARTIAL_BUCKETS.join(", ")} for a partial completion`);
    }
    return partialRatio;
  }
  if (partialRatio !== undefined) throw new RangeError("partialRatio is only allowed with a partial completion");
  return completion === "complete" ? 1 : 0;
}

export type EntryScoreInput = { difficulty: number; completion: ScoredCompletion; partialRatio?: number };

/** Daily performance score for one entry: 10 x difficultyFactor x effort, always within 0-10. */
export function entryScore({ difficulty, completion, partialRatio }: EntryScoreInput): number {
  return SCORE_MAX * difficultyFactor(difficulty) * effort(completion, partialRatio);
}

/**
 * Score for an assessment as the model or user states it. `unknown` and `excused` produce no score
 * (they never enter the trend); everything else is scored by entryScore.
 */
export function scoreFromAssessment(input: { difficulty: number; completion: Completion; partialRatio?: number }): number | null {
  if (input.completion === "unknown" || input.completion === "excused") {
    assertDifficulty(input.difficulty);
    return null;
  }
  return entryScore({ difficulty: input.difficulty, completion: input.completion, partialRatio: input.partialRatio });
}

/** One observation per field-day: the highest score of that day (a later completion overrides an earlier miss). */
export function dayScore(entryScores: readonly number[]): number | null {
  return entryScores.length === 0 ? null : Math.max(...entryScores);
}
