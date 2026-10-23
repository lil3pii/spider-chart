// What a stated assessment turns into (docs/SCORING_RULES.md section 3 and 12). Shared by manual logging and the
// AI pipeline so there is exactly one implementation of these rules (REQ-SCR-01). Pure.
import { entryScore } from "./entry";

/** Categories that can excuse a scheduled miss. Mirrors EXCUSING_CATEGORIES in src/contracts/scoring.ts. */
export const EXCUSING = ["illness", "injury", "emergency"] as const;

export type Assessment = {
  completion: "complete" | "partial" | "missed" | "unknown" | "excused";
  partialRatio?: number | undefined;
  excuseCategory?: "illness" | "injury" | "emergency" | "fatigue" | "other" | undefined;
};
export type DerivedExpectation = "scheduled" | "planned_rest" | "none";

export type PlanOutcome =
  | { kind: "entry"; completion: "complete" | "partial" | "missed" | "excused"; partialRatio: number | null; status: "confirmed" | "excused"; score: number | null }
  | { kind: "skip"; reason: "unknown" | "no_expectation" | "planned_rest" }
  | { kind: "invalid"; code: "NOT_EXCUSABLE" };

export const isExcusing = (category: string | null | undefined): boolean => (EXCUSING as readonly string[]).includes(category ?? "");

/**
 * - complete / partial: always an entry (credit even when nothing was expected)
 * - unknown: skipped (the user did not say)
 * - missed / excused: only counts when something was scheduled; rest days and unexpected activities are skipped
 * - a scheduled miss with illness, injury or emergency is excused (no score, outside the trend); anything else scores 0
 * - `excused` without an excusing category is invalid
 */
export function planAssessment(input: { difficulty: number; expectation: DerivedExpectation; assessment: Assessment }): PlanOutcome {
  const { difficulty, expectation, assessment } = input;

  if (assessment.completion === "unknown") return { kind: "skip", reason: "unknown" };

  if (assessment.completion === "complete" || assessment.completion === "partial") {
    const partialRatio = assessment.completion === "partial" ? (assessment.partialRatio ?? null) : null;
    const score = entryScore({ difficulty, completion: assessment.completion, ...(partialRatio !== null ? { partialRatio } : {}) });
    return { kind: "entry", completion: assessment.completion, partialRatio, status: "confirmed", score };
  }

  if (assessment.completion === "excused" && !isExcusing(assessment.excuseCategory)) return { kind: "invalid", code: "NOT_EXCUSABLE" };
  if (expectation === "planned_rest") return { kind: "skip", reason: "planned_rest" };
  if (expectation === "none") return { kind: "skip", reason: "no_expectation" };
  if (isExcusing(assessment.excuseCategory)) return { kind: "entry", completion: "excused", partialRatio: null, status: "excused", score: null };
  return { kind: "entry", completion: "missed", partialRatio: null, status: "confirmed", score: entryScore({ difficulty, completion: "missed" }) };
}
