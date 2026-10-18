// Verifies the TypeScript scoring core against the independent Python oracle's fixtures
// (docs/fixtures/scoring-fixtures.json) and against property tests.
import { describe, expect, it } from "vitest";
import { RULES_VERSION as CONTRACT_RULES_VERSION } from "@/contracts/scoring";
import { expectedOf, fixtures, type EntryOnly, type F1, type F6, type F7, type F8, type F10, type F11, type F12 } from "../helpers/fixtures";
import {
  MAX_DAILY_DROP,
  RULES_VERSION,
  addDays,
  buildTrendSnapshots,
  contributions,
  dayScore,
  daysBetween,
  difficultyCeiling,
  effectiveTrend,
  entryScore,
  resolveSelfWeight,
  rollup,
  rollupTree,
  scoreFromAssessment,
  trendAsOf,
  type Observation,
} from "@/lib/scoring";

const TODAY = "2026-10-17";

/** Observations given as [ageInDays, score] relative to TODAY. */
const series = (pairs: [number, number][]): Observation[] =>
  pairs.map(([age, score]) => ({ localDate: addDays(TODAY, -age), score }));
const lastOf = (pairs: [number, number][]) => buildTrendSnapshots(series(pairs)).at(-1)!;
const close = (actual: number | null, wanted: number) => expect(actual).toBeCloseTo(wanted, 2);

const C = (difficulty: number) => entryScore({ difficulty, completion: "complete" });

describe("rules version", () => {
  it("matches the contract constant", () => expect(RULES_VERSION).toBe(CONTRACT_RULES_VERSION));
  it("matches the fixtures", () => {
    expect(fixtures.rulesVersion).toBe(RULES_VERSION);
    expect(fixtures.maxDailyDrop).toBe(MAX_DAILY_DROP);
    expect(fixtures.tolerance).toBe(0.01);
  });
});

describe("daily entry score (REQ-SCR-05, 06)", () => {
  it("F2 study partial", () => close(entryScore({ difficulty: 7, completion: "partial", partialRatio: 0.5 }), expectedOf<EntryOnly>("F2").entryScore as number));
  it("F3 sleep partial", () => close(entryScore({ difficulty: 4, completion: "partial", partialRatio: 0.75 }), expectedOf<EntryOnly>("F3").entryScore as number));
  it("F7 difficulty ceilings", () => {
    const e = expectedOf<F7>("F7");
    close(C(1), e.d1);
    close(C(5), e.d5);
    close(C(10), e.d10);
    expect(difficultyCeiling(10)).toBeCloseTo(10, 10);
  });
  it("F9 credit without expectation", () => close(C(2), expectedOf<EntryOnly>("F9").entryScore as number));
  it("a miss scores zero and a partial sits between miss and complete", () => {
    const miss = entryScore({ difficulty: 5, completion: "missed" });
    const half = entryScore({ difficulty: 5, completion: "partial", partialRatio: 0.5 });
    expect(miss).toBe(0);
    expect(half).toBeGreaterThan(miss);
    expect(half).toBeLessThan(C(5));
  });
  it("never exceeds 10 for any difficulty", () => {
    for (let d = 1; d <= 10; d++) expect(C(d)).toBeLessThanOrEqual(10);
  });
  it("F4 / F5: unknown and excused produce no score", () => {
    expect(scoreFromAssessment({ difficulty: 5, completion: "unknown" })).toBeNull();
    expect(scoreFromAssessment({ difficulty: 5, completion: "excused" })).toBeNull();
    expect(expectedOf<EntryOnly>("F4").entryScore).toBeNull();
    expect(expectedOf<EntryOnly>("F5").entryScore).toBeNull();
  });
  it("rejects invalid inputs instead of rounding", () => {
    expect(() => entryScore({ difficulty: 0, completion: "complete" })).toThrow(RangeError);
    expect(() => entryScore({ difficulty: 11, completion: "complete" })).toThrow(RangeError);
    expect(() => entryScore({ difficulty: 5.5, completion: "complete" })).toThrow(RangeError);
    expect(() => entryScore({ difficulty: 5, completion: "partial" })).toThrow(RangeError);
    expect(() => entryScore({ difficulty: 5, completion: "partial", partialRatio: 0.6 })).toThrow(RangeError);
    expect(() => entryScore({ difficulty: 5, completion: "complete", partialRatio: 0.5 })).toThrow(RangeError);
  });
  it("F6 one observation per day is the highest entry", () => {
    const e = expectedOf<F6>("F6");
    expect(dayScore([entryScore({ difficulty: 5, completion: "partial", partialRatio: 0.5 }), C(5)])).toBeCloseTo(e.dayScore, 2);
    expect(dayScore([])).toBeNull();
  });
});

describe("trend with the daily drop cap (OQ-01)", () => {
  it("F1 trends", () => {
    const f1 = expectedOf<F1>("F1");
    const t = f1.trend;
    close(lastOf([[6, C(6)], [4, C(6)], [2, C(6)], [0, C(6)]]).trend, t.gym);
    close(lastOf([[7, C(5)], [0, C(5)]]).trend, t.biceps);
    close(lastOf([[10, entryScore({ difficulty: 5, completion: "partial", partialRatio: 0.75 })]]).trend, t.lats);
    const partial = entryScore({ difficulty: 5, completion: "partial", partialRatio: 0.75 });
    close(lastOf([[8, C(5)], [5, C(5)], [2, partial]]).trend, t.backBefore);
    const after = lastOf([[8, C(5)], [5, C(5)], [2, partial], [0, 0]]);
    close(after.trend, t.backAfter);
    close(after.raw, t.backAfterRaw);
    expect(after.capped).toBe(t.backCapApplied);
    close(after.confidence, f1.backConfidenceAfter);
  });
  it("F10 single miss is capped", () => {
    const e = expectedOf<F10>("F10");
    const before = lastOf([[8, 9], [5, 9], [2, 9]]);
    const after = lastOf([[8, 9], [5, 9], [2, 9], [0, 0]]);
    close(before.trend, e.before);
    close(after.raw, e.afterRaw);
    close(after.trend, e.after);
    close(before.trend - after.trend, e.drop);
    expect(after.capped).toBe(e.capApplied);
  });
  it("F11 recovery is not capped", () => {
    const e = expectedOf<F11>("F11");
    const last = lastOf([[6, 0], [0, 9]]);
    close(last.trend, e.trend);
    close(last.raw, e.raw);
    expect(last.capped).toBe(e.capApplied);
  });
  it("F12 repeated misses keep falling by at most the cap per observation day", () => {
    const e = expectedOf<F12>("F12");
    const last = lastOf([[10, 9], [8, 0], [6, 0]]);
    close(last.trend, e.after);
    close(last.raw, e.raw);
  });
  it("days without observations are absent, not zero", () => {
    const snaps = buildTrendSnapshots(series([[30, 8], [0, 8]]));
    expect(snaps).toHaveLength(2);
    close(snaps[1]!.trend, 8);
  });
  it("rejects duplicate days and out-of-range scores", () => {
    expect(() => buildTrendSnapshots([{ localDate: TODAY, score: 5 }, { localDate: TODAY, score: 6 }])).toThrow(RangeError);
    expect(() => buildTrendSnapshots([{ localDate: TODAY, score: 10.5 }])).toThrow(RangeError);
    expect(() => buildTrendSnapshots([{ localDate: TODAY, score: -1 }])).toThrow(RangeError);
  });
  it("returns an empty series for no observations", () => expect(buildTrendSnapshots([])).toEqual([]));
  it("ignores observations older than the 60-day window", () => {
    const last = buildTrendSnapshots(series([[100, 0], [0, 9]])).at(-1)!;
    expect(last.observationCount).toBe(1);
    close(last.raw, 9);
  });

  it("property: trend stays on the 0-10 scale and obeys the cap, for random histories", () => {
    let seed = 20261017;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let run = 0; run < 300; run++) {
      const days = new Set<number>();
      const n = 1 + Math.floor(random() * 25);
      while (days.size < n) days.add(Math.floor(random() * 120));
      const obs = [...days].map((age) => ({ localDate: addDays(TODAY, -age), score: random() * 10 }));
      const snaps = buildTrendSnapshots(obs);
      expect(snaps).toHaveLength(n);
      let previous: number | null = null;
      for (const s of snaps) {
        expect(s.trend).toBeGreaterThanOrEqual(0);
        expect(s.trend).toBeLessThanOrEqual(10);
        expect(s.raw).toBeGreaterThanOrEqual(0);
        expect(s.raw).toBeLessThanOrEqual(10);
        expect(s.trend).toBeGreaterThanOrEqual(s.raw - 1e-9); // the cap only ever raises a falling value
        expect(s.confidence).toBeGreaterThan(0);
        expect(s.confidence).toBeLessThanOrEqual(1);
        if (previous !== null) expect(s.trend).toBeGreaterThanOrEqual(previous - MAX_DAILY_DROP - 1e-9);
        previous = s.trend;
      }
      // deterministic: same input, same output
      expect(buildTrendSnapshots(obs)).toEqual(snaps);
    }
  });
});

describe("trend lookup, staleness and expiry", () => {
  const snaps = buildTrendSnapshots([{ localDate: "2026-09-01", score: 7 }]);
  it("finds the latest snapshot at or before a date", () => {
    expect(trendAsOf(snaps, "2026-08-31").snapshot).toBeNull();
    expect(trendAsOf(snaps, "2026-09-01").snapshot?.trend).toBe(7);
  });
  it("flags stale after 14 days and expired after 60, and never invents a zero", () => {
    expect(trendAsOf(snaps, addDays("2026-09-01", 14)).stale).toBe(false);
    expect(trendAsOf(snaps, addDays("2026-09-01", 15)).stale).toBe(true);
    expect(trendAsOf(snaps, addDays("2026-09-01", 60)).expired).toBe(false);
    const expired = trendAsOf(snaps, addDays("2026-09-01", 61));
    expect(expired.expired).toBe(true);
    expect(effectiveTrend(expired)).toBeNull();
    expect(effectiveTrend(trendAsOf(snaps, "2026-08-01"))).toBeNull();
  });
});

describe("rollup and weighted contribution (REQ-NST-02)", () => {
  it("F8 pure rollup with importance weights", () => {
    close(rollup(null, 0, [{ importance: 2, value: 8 }, { importance: 1, value: 5 }]), expectedOf<F8>("F8").rollup);
  });
  it("F1 gym rollup, with and without the back miss being expected", () => {
    const e = expectedOf<F1>("F1");
    const node = (id: string, parentId: string | null, selfTrend: number | null, goal = false) =>
      ({ id, parentId, importance: 1, selfWeight: null, hasOwnGoal: goal, selfTrend });
    const tree = (back: number) => [node("gym", null, e.trend.gym, true), node("biceps", "gym", e.trend.biceps), node("back", "gym", back), node("lats", "gym", e.trend.lats)];
    close(rollupTree(tree(e.trend.backAfter)).get("gym")!.rollup, e.gymRollup);
    close(rollupTree(tree(e.trend.backBefore)).get("gym")!.rollup, e.gymRollupIfBackNotPlanned);
  });
  it("contributions add up to the rollup", () => {
    const kids = [{ importance: 2, value: 8 }, { importance: 1, value: null }, { importance: 1, value: 4 }];
    for (const [self, weight] of [[9, 0.4], [null, 0.4], [9, 0], [9, 1]] as const) {
      const parts = contributions(self, weight, kids);
      const total = (parts.self ?? 0) + parts.children.reduce<number>((s, v) => s + (v ?? 0), 0);
      expect(total).toBeCloseTo(rollup(self, weight, kids) ?? 0, 10);
    }
  });
  it("children without data are excluded from the weighting", () => {
    close(rollup(null, 0, [{ importance: 1, value: 6 }, { importance: 2, value: null }]), 6);
  });
  it("returns null when nothing has data, and the own trend when no child does", () => {
    expect(rollup(null, 0.4, [{ importance: 1, value: null }])).toBeNull();
    expect(rollup(7, 0.4, [{ importance: 1, value: null }])).toBe(7);
  });
  it("does not double count: a parent's own trend is separate from its children", () => {
    const nodes = [
      { id: "p", parentId: null, importance: 1, selfWeight: 0.4, hasOwnGoal: true, selfTrend: 10 },
      { id: "c", parentId: "p", importance: 1, selfWeight: null, hasOwnGoal: false, selfTrend: 0 },
    ];
    const result = rollupTree(nodes);
    close(result.get("p")!.rollup, 4); // 0.4 * 10 + 0.6 * 0
    close(result.get("c")!.contributionToParent, 0);
    close(result.get("p")!.selfContribution, 4);
  });
  it("rolls up several levels", () => {
    const n = (id: string, parentId: string | null, selfTrend: number | null) => ({ id, parentId, importance: 1, selfWeight: null, hasOwnGoal: false, selfTrend });
    const result = rollupTree([n("a", null, null), n("b", "a", null), n("c", "b", 6), n("d", "b", 8)]);
    close(result.get("b")!.rollup, 7);
    close(result.get("a")!.rollup, 7);
    close(result.get("c")!.contributionToParent, 3);
  });
  it("detects cycles and validates weights", () => {
    const n = (id: string, parentId: string) => ({ id, parentId, importance: 1, selfWeight: null, hasOwnGoal: false, selfTrend: 1 });
    expect(() => rollupTree([n("a", "b"), n("b", "a")])).toThrow();
    expect(() => resolveSelfWeight(1.5, true)).toThrow(RangeError);
    expect(() => rollup(5, 0.4, [{ importance: 3, value: 5 }])).toThrow(RangeError);
    expect(resolveSelfWeight(null, true)).toBe(0.4);
    expect(resolveSelfWeight(null, false)).toBe(0);
  });
});

describe("calendar dates", () => {
  it("computes day differences across month and year ends", () => {
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2026-10-17", "2026-10-10")).toBe(-7);
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
  it("rejects invalid dates", () => {
    expect(() => daysBetween("2026-02-31", "2026-03-01")).toThrow(RangeError);
    expect(() => daysBetween("17-10-2026", "2026-10-17")).toThrow(RangeError);
  });
});
