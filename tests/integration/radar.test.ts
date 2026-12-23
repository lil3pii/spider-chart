// End-to-end check of scoring core + snapshots + radar against the oracle fixtures (scenario F1).
import { afterAll, describe, expect, it } from "vitest";
import { expectedOf, type F1 } from "../helpers/fixtures";
import { cleanupTestUsers, hasDatabase, signUpUser } from "./helpers";

const TODAY = "2026-10-17";
const f1 = expectedOf<F1>("F1");

describe.skipIf(!hasDatabase)("radar from stored entries (REQ-CHT-01, REQ-SCR-03, REQ-NST-02)", () => {
  afterAll(cleanupTestUsers);

  async function setup() {
    const { getDb } = await import("@/lib/db/client");
    const { addDays, entryScore } = await import("@/lib/scoring");
    const { dateOnly } = await import("@/lib/time");
    const { rebuildFieldSnapshots } = await import("@/lib/services/snapshots");
    const { getRadar } = await import("@/lib/services/radar");
    const { userId } = await signUpUser();
    const db = getDb();

    const mk = (name: string, difficulty: number, extra: Record<string, unknown> = {}) =>
      db.field.create({ data: { userId, name, color: "#112233", difficulty, ...extra } });
    const gym = await mk("Gym", 6, { goalText: "Train four times a week" });
    const kid = (name: string, sortOrder: number) => mk(name, 5, { parentId: gym.id, depth: 1, sortOrder });
    const biceps = await kid("Biceps", 0);
    const back = await kid("Back", 1);
    const lats = await kid("Lats", 2);
    const study = await mk("Study", 7, { sortOrder: 1 });

    const add = async (
      fieldId: string,
      difficulty: number,
      age: number,
      completion: "complete" | "partial" | "missed",
      partialRatio?: number,
      status: "confirmed" | "proposed" | "excused" = "confirmed",
    ) => {
      const localDate = addDays(TODAY, -age);
      const event = await db.activityEvent.create({
        data: { userId, localDate: dateOnly(localDate), occurredAt: new Date(), description: "x", fingerprint: crypto.randomUUID(), source: "manual" },
      });
      await db.scoreEntry.create({
        data: {
          userId, fieldId, activityEventId: event.id, localDate: dateOnly(localDate), completion,
          partialRatio: partialRatio ?? null, expectation: "scheduled", difficultyApplied: difficulty,
          computedScore: status === "excused" ? null : entryScore({ difficulty, completion, ...(partialRatio !== undefined ? { partialRatio } : {}) }),
          rulesVersion: "scoring-v1", status, reasoning: "r", evidence: ["e"], confidence: 1,
        },
      });
    };

    // Scenario F1: gym 6/4/2/0 days ago complete; biceps 7 and 0; back 8,5 complete, 2 partial 0.75, 0 missed; lats 10 partial 0.75.
    for (const age of [6, 4, 2, 0]) await add(gym.id, 6, age, "complete");
    for (const age of [7, 0]) await add(biceps.id, 5, age, "complete");
    await add(back.id, 5, 8, "complete");
    await add(back.id, 5, 5, "complete");
    await add(back.id, 5, 2, "partial", 0.75);
    await add(back.id, 5, 0, "missed");
    await add(lats.id, 5, 10, "partial", 0.75);

    const rebuildAll = async () => {
      for (const f of [gym, biceps, back, lats, study]) await rebuildFieldSnapshots(userId, f.id);
    };
    await rebuildAll();
    return { userId, db, gym, biceps, back, lats, study, add, rebuildAll, getRadar };
  }

  it("reproduces the oracle's Gym rollup and shows no-data as null, never zero", async () => {
    const { userId, getRadar, gym, study } = await setup();
    const radar = await getRadar(userId, { date: TODAY });
    expect(radar.scaleMax).toBe(10);
    expect(radar.axes.map((a) => a.name)).toEqual(["Gym", "Study"]);
    const g = radar.axes.find((a) => a.fieldId === gym.id)!;
    const s = radar.axes.find((a) => a.fieldId === study.id)!;
    expect(g.rollupScore).toBeCloseTo(f1.gymRollup, 2);
    expect(g.selfTrendScore).toBeCloseTo(f1.trend.gym, 2);
    expect(g.hasChildren).toBe(true);
    expect(g.contributionToParent).toBeNull();
    expect(s.rollupScore).toBeNull();
    expect(s.confidence).toBe(0);
  });

  it("returns the subchart with weighted contributions that add up to the parent", async () => {
    const { userId, getRadar, gym } = await setup();
    const radar = await getRadar(userId, { parentId: gym.id, date: TODAY });
    const byName = Object.fromEntries(radar.axes.map((a) => [a.name, a]));
    expect(byName.Biceps?.rollupScore).toBeCloseTo(f1.trend.biceps, 2);
    expect(byName.Back?.rollupScore).toBeCloseTo(f1.trend.backAfter, 2); // capped: 6.42, not 5.17
    expect(byName.Lats?.rollupScore).toBeCloseTo(f1.trend.lats, 2);
    const childPoints = radar.axes.reduce((sum, a) => sum + (a.contributionToParent ?? 0), 0);
    expect(childPoints + 0.4 * f1.trend.gym).toBeCloseTo(f1.gymRollup, 2);
  });

  it("explains the parent's score: its own part plus each child's contribution", async () => {
    const { userId, getRadar, gym } = await setup();
    const radar = await getRadar(userId, { parentId: gym.id, date: TODAY });
    expect(radar.parent?.name).toBe("Gym");
    expect(radar.parent?.selfWeight).toBe(0.4);
    expect(radar.parent?.rollupScore).toBeCloseTo(f1.gymRollup, 2);
    expect(radar.parent?.selfContribution).toBeCloseTo(0.4 * f1.trend.gym, 2);
    const childTotal = radar.axes.reduce((sum, a) => sum + (a.contributionToParent ?? 0), 0);
    expect((radar.parent?.selfContribution ?? 0) + childTotal).toBeCloseTo(radar.parent?.rollupScore ?? -1, 2);
    expect((await getRadar(userId, { date: TODAY })).parent).toBeNull();
  });

  it("ignores unconfirmed and excused entries", async () => {
    const { userId, getRadar, biceps, add, rebuildAll } = await setup();
    await add(biceps.id, 5, 1, "missed", undefined, "proposed");
    await add(biceps.id, 5, 3, "missed", undefined, "excused");
    await rebuildAll();
    const radar = await getRadar(userId, { date: TODAY });
    expect(radar.axes.find((a) => a.name === "Gym")?.rollupScore).toBeCloseTo(f1.gymRollup, 2);
  });

  it("rebuilding snapshots is idempotent", async () => {
    const { userId, db, rebuildAll } = await setup();
    const before = await db.dailySnapshot.count({ where: { userId } });
    await rebuildAll();
    await rebuildAll();
    expect(await db.dailySnapshot.count({ where: { userId } })).toBe(before);
    const looked = await db.dailySnapshot.findFirst({ where: { userId, trendScore: { gt: f1.trend.backAfter - 0.01, lt: f1.trend.backAfter + 0.01 } } });
    expect(looked?.rawTrendScore).toBeCloseTo(f1.trend.backAfterRaw, 2);
  });

  it("flags stale data after 14 days and reports no data after 60", async () => {
    const { userId, getRadar, gym } = await setup();
    // Before any observation: "no data" is its own state and is never flagged stale (D-81).
    const noData = await getRadar(userId, { date: "2026-10-05" });
    const noDataAxis = noData.axes.find((a) => a.fieldId === gym.id)!;
    expect(noDataAxis.rollupScore).toBeNull();
    expect(noDataAxis.stale).toBe(false);
    expect(noDataAxis.hasStaleContributor).toBe(false);
    // 19 days after the last observation: the data participates and is flagged stale.
    const stale = await getRadar(userId, { date: "2026-11-05" });
    const staleAxis = stale.axes.find((a) => a.fieldId === gym.id)!;
    expect(staleAxis.rollupScore).not.toBeNull();
    expect(staleAxis.stale).toBe(true);
    expect(staleAxis.hasStaleContributor).toBe(true);
    expect(staleAxis.allContributorsStale).toBe(true);
    const expired = await getRadar(userId, { date: "2027-01-10" });
    expect(expired.axes.find((a) => a.fieldId === gym.id)?.rollupScore).toBeNull();
  });

  it("answers for a past date using only observations up to that date", async () => {
    const { userId, getRadar, gym } = await setup();
    const earlier = await getRadar(userId, { date: "2026-10-12" });
    const g = earlier.axes.find((a) => a.fieldId === gym.id)!;
    expect(g.lastObservedOn).not.toBeNull();
    expect((g.lastObservedOn ?? "") <= "2026-10-12").toBe(true);
  });

  it("rejects an unknown or foreign parent", async () => {
    const { userId, getRadar } = await setup();
    await expect(getRadar(userId, { parentId: crypto.randomUUID(), date: TODAY })).rejects.toThrow();
  });
});
