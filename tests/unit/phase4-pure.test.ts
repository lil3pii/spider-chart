import { describe, expect, it } from "vitest";
import { buildTrendGeometry } from "@/lib/chart/trend-geometry";
import { deriveExpectation, type ExpectationField } from "@/lib/fields/expectation";
import { aggregateTrend, periodStart, startOfMonth, startOfWeek, weekdayOf } from "@/lib/scoring";

describe("calendar helpers", () => {
  it("knows weekdays and period starts", () => {
    expect(weekdayOf("2026-10-18")).toBe(0); // Sunday
    expect(weekdayOf("2026-10-19")).toBe(1);
    expect(startOfWeek("2026-10-18")).toBe("2026-10-12"); // Sunday belongs to the week that began on Monday the 12th
    expect(startOfWeek("2026-10-19")).toBe("2026-10-19");
    expect(startOfMonth("2026-10-31")).toBe("2026-10-01");
    expect(periodStart("2026-10-17", "day")).toBe("2026-10-17");
  });
});

describe("trend aggregation", () => {
  const snaps = [
    { localDate: "2026-10-12", trend: 6, confidence: 0.5 },
    { localDate: "2026-10-14", trend: 7, confidence: 0.7 },
    { localDate: "2026-10-26", trend: 8, confidence: 0.9 },
  ];
  const daily = [{ localDate: "2026-10-12", score: 6 }, { localDate: "2026-10-14", score: 8 }, { localDate: "2026-10-26", score: 9 }];

  it("returns one point per observation day for day granularity", () => {
    const points = aggregateTrend(snaps, daily, "day");
    expect(points.map((p) => p.localDate)).toEqual(["2026-10-12", "2026-10-14", "2026-10-26"]);
    expect(points[1]?.dailyScore).toBe(8);
  });
  it("uses the last trend of the week and the mean of its daily scores", () => {
    const points = aggregateTrend(snaps, daily, "week");
    expect(points).toHaveLength(2); // the week of the 19th has no data: absent, not zero
    expect(points[0]).toEqual({ localDate: "2026-10-12", trendScore: 7, dailyScore: 7, confidence: 0.7 });
    expect(points[1]?.localDate).toBe("2026-10-26");
  });
  it("groups by month", () => {
    const points = aggregateTrend(snaps, daily, "month");
    expect(points).toHaveLength(1);
    expect(points[0]?.trendScore).toBe(8);
    expect(points[0]?.dailyScore).toBeCloseTo((6 + 8 + 9) / 3, 10);
  });
  it("handles empty input and unsorted input", () => {
    expect(aggregateTrend([], [], "week")).toEqual([]);
    expect(aggregateTrend([...snaps].reverse(), daily, "day")[0]?.localDate).toBe("2026-10-12");
  });
});

describe("expectation derivation (SCORING_RULES section 2)", () => {
  // 2026-10-19 is a Monday (1); 2026-10-20 Tuesday (2); 2026-10-21 Wednesday (3).
  const gym: ExpectationField = {
    id: "gym", parentId: null,
    schedule: {
      weekly: [{ weekday: 1, kind: "expected", sessionPlan: "pull" }, { weekday: 3, kind: "rest" }],
      sessionPlans: [{ name: "pull", fieldIds: ["biceps", "back"] }],
    },
  };
  const fields: ExpectationField[] = [
    gym,
    { id: "biceps", parentId: "gym", schedule: null },
    { id: "legs", parentId: "gym", schedule: null },
    { id: "deep", parentId: "back", schedule: null },
    { id: "back", parentId: "gym", schedule: null },
    { id: "study", parentId: null, schedule: { weekly: [{ weekday: 2, kind: "expected" }], sessionPlans: [] } },
  ];

  it("uses the field's own weekly entry", () => {
    expect(deriveExpectation("gym", fields, "2026-10-19")).toBe("scheduled");
    expect(deriveExpectation("gym", fields, "2026-10-21")).toBe("planned_rest");
    expect(deriveExpectation("gym", fields, "2026-10-20")).toBe("none");
    expect(deriveExpectation("study", fields, "2026-10-20")).toBe("scheduled");
  });
  it("derives a subfield's expectation from the parent's session plan", () => {
    expect(deriveExpectation("biceps", fields, "2026-10-19")).toBe("scheduled");
    expect(deriveExpectation("back", fields, "2026-10-19")).toBe("scheduled");
    expect(deriveExpectation("deep", fields, "2026-10-19")).toBe("scheduled"); // below a planned field
    expect(deriveExpectation("legs", fields, "2026-10-19")).toBe("none"); // not in the Pull plan
  });
  it("inherits a parent's rest day", () => {
    expect(deriveExpectation("biceps", fields, "2026-10-21")).toBe("planned_rest");
  });
  it("is none for unknown fields and unscheduled days", () => {
    expect(deriveExpectation("nope", fields, "2026-10-19")).toBe("none");
    expect(deriveExpectation("biceps", fields, "2026-10-20")).toBe("none");
  });
  it("does not loop on corrupt cyclic data", () => {
    const loop: ExpectationField[] = [{ id: "a", parentId: "b", schedule: null }, { id: "b", parentId: "a", schedule: null }];
    expect(deriveExpectation("a", loop, "2026-10-19")).toBe("none");
  });
});

describe("trend chart geometry", () => {
  const base = { width: 400, height: 200, padding: { left: 40, right: 10, top: 10, bottom: 30 } };
  const domain = { from: "2026-10-01", to: "2026-10-31" };

  it("places points by date and maps 0-10 to the plot height", () => {
    const g = buildTrendGeometry({ ...base, domain, granularity: "day", points: [{ localDate: "2026-10-01", trendScore: 10, dailyScore: null }, { localDate: "2026-10-31", trendScore: 0, dailyScore: 5 }] });
    expect(g.points[0]).toMatchObject({ x: 40, y: 10, dailyY: null });
    expect(g.points[1]).toMatchObject({ x: 390, y: 170 });
    expect(g.points[1]?.dailyY).toBe(90);
  });
  it("gives missing days no point at all (never zero)", () => {
    const g = buildTrendGeometry({ ...base, domain, granularity: "day", points: [{ localDate: "2026-10-05", trendScore: 7, dailyScore: 7 }] });
    expect(g.points).toHaveLength(1);
    expect(g.segments).toHaveLength(0);
  });
  it("draws long gaps dashed and short ones solid", () => {
    const g = buildTrendGeometry({ ...base, domain, granularity: "day", points: [
      { localDate: "2026-10-01", trendScore: 7, dailyScore: 7 }, { localDate: "2026-10-03", trendScore: 7, dailyScore: 7 }, { localDate: "2026-10-20", trendScore: 7, dailyScore: 7 },
    ] });
    expect(g.segments.map((s) => s.dashed)).toEqual([false, true]);
  });
  it("ignores points outside the domain and clamps out-of-range scores", () => {
    const g = buildTrendGeometry({ ...base, domain, granularity: "day", points: [{ localDate: "2026-09-01", trendScore: 5, dailyScore: null }, { localDate: "2026-10-10", trendScore: 12, dailyScore: null }] });
    expect(g.points).toHaveLength(1);
    expect(g.points[0]?.y).toBe(10);
  });
  it("centers a single-day domain and offers six y ticks", () => {
    const g = buildTrendGeometry({ ...base, domain: { from: "2026-10-01", to: "2026-10-01" }, granularity: "day", points: [{ localDate: "2026-10-01", trendScore: 5, dailyScore: null }] });
    expect(g.points[0]?.x).toBe(215);
    expect(g.yTicks).toHaveLength(6);
  });
  it("places settings-change markers inside the domain only", () => {
    const g = buildTrendGeometry({ ...base, domain, granularity: "day", points: [], markers: [{ localDate: "2026-10-16", kind: "difficulty" }, { localDate: "2026-09-01", kind: "goal" }] });
    expect(g.markers).toHaveLength(1);
    expect(g.markers[0]?.kind).toBe("difficulty");
  });
});
