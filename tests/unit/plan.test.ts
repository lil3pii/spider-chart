import { describe, expect, it } from "vitest";
import { planAssessment, type Assessment, type DerivedExpectation } from "@/lib/scoring";

const plan = (assessment: Assessment, expectation: DerivedExpectation = "none", difficulty = 5) => planAssessment({ difficulty, expectation, assessment });

describe("assessment planning (shared by manual logging and the AI pipeline)", () => {
  it("scores completions and partials whatever was expected", () => {
    for (const expectation of ["none", "scheduled", "planned_rest"] as const) {
      const full = plan({ completion: "complete" }, expectation);
      expect(full.kind === "entry" && full.status).toBe("confirmed");
      expect(full.kind === "entry" ? full.score : -1).toBeCloseTo(8.8889, 3);
    }
    const half = plan({ completion: "partial", partialRatio: 0.5 }, "none", 7);
    expect(half.kind === "entry" ? half.score : -1).toBeCloseTo(4.6667, 3);
  });
  it("skips unknown", () => {
    expect(plan({ completion: "unknown" }, "scheduled")).toEqual({ kind: "skip", reason: "unknown" });
  });
  it("counts a scheduled miss as zero and keeps fatigue as a miss", () => {
    expect(plan({ completion: "missed", excuseCategory: "fatigue" }, "scheduled")).toEqual({ kind: "entry", completion: "missed", partialRatio: null, status: "confirmed", score: 0 });
    expect(plan({ completion: "missed" }, "scheduled")).toMatchObject({ kind: "entry", score: 0 });
  });
  it("excuses only illness, injury and emergency, with no score", () => {
    for (const category of ["illness", "injury", "emergency"] as const) {
      expect(plan({ completion: "missed", excuseCategory: category }, "scheduled")).toEqual({ kind: "entry", completion: "excused", partialRatio: null, status: "excused", score: null });
    }
    expect(plan({ completion: "excused", excuseCategory: "illness" }, "scheduled")).toMatchObject({ status: "excused", score: null });
  });
  it("never counts a miss when nothing was expected or on a rest day", () => {
    expect(plan({ completion: "missed" }, "none")).toEqual({ kind: "skip", reason: "no_expectation" });
    expect(plan({ completion: "missed" }, "planned_rest")).toEqual({ kind: "skip", reason: "planned_rest" });
    expect(plan({ completion: "missed", excuseCategory: "illness" }, "none")).toEqual({ kind: "skip", reason: "no_expectation" });
  });
  it("rejects `excused` without an excusing category", () => {
    expect(plan({ completion: "excused" }, "scheduled")).toEqual({ kind: "invalid", code: "NOT_EXCUSABLE" });
    expect(plan({ completion: "excused", excuseCategory: "fatigue" }, "scheduled")).toEqual({ kind: "invalid", code: "NOT_EXCUSABLE" });
  });
  it("matches the difficulty ceiling for a full day", () => {
    const top = plan({ completion: "complete" }, "none", 10);
    expect(top.kind === "entry" ? top.score : -1).toBeCloseTo(10, 10);
  });
});
