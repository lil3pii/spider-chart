// Regression matrix R1-R27 for the Dynamic Hybrid Parent/Child Rollup (decision D-81).
// Pure functions only: no database, no network. Confidence uses participation allocation
// coefficients; staleness flags are computed over participating sources only.
import { describe, expect, it } from "vitest";
import { contributions, resolveSelfWeight, rollup, rollupTree, type TreeNode } from "@/lib/scoring";

const node = (id: string, selfTrend: number | null, extra: Partial<TreeNode> = {}): TreeNode => ({
  id,
  parentId: null,
  importance: 1,
  selfWeight: null,
  selfTrend,
  selfStale: false,
  selfConfidence: selfTrend === null ? null : 1,
  ...extra,
});

describe("hybrid rollup: participation and normalization (D-81)", () => {
  it("R1 parent-only: the parent takes 100% when no child has data", () => {
    const tree = [node("p", 6.5), node("c", null)];
    expect(rollupTree(tree).get("p")!.rollup).toBe(6.5);
    expect(rollupTree(tree).get("p")!.confidence).toBe(1);
  });
  it("R2 children-only: children renormalize to 100% when the parent has no data", () => {
    const tree = [node("p", null, { selfConfidence: null }), node("a", 9, { parentId: "p", importance: 2 }), node("b", 5, { parentId: "p" })];
    const result = rollupTree(tree).get("p")!;
    expect(result.rollup).toBeCloseTo(23 / 3, 10);
    expect(result.confidence).toBeCloseTo((2 * 1 + 1 * 1) / 3, 10);
  });
  it("R3 parent + children: default 0.4 allocation, contributions sum to the rollup", () => {
    const tree = [node("p", 7, { selfWeight: null }), node("a", 9, { parentId: "p", importance: 2 }), node("b", 5, { parentId: "p" })];
    const result = rollupTree(tree).get("p")!;
    expect(result.rollup).toBeCloseTo(7.4, 10);
    expect(result.selfContribution).toBeCloseTo(2.8, 10);
    expect(result.confidence).toBeCloseTo(0.4 * 1 + 0.6 * 1, 10);
    const parts = contributions(7, null, [{ importance: 2, value: 9 }, { importance: 1, value: 5 }]);
    expect((parts.self ?? 0) + (parts.children[0] ?? 0) + (parts.children[1] ?? 0)).toBeCloseTo(7.4, 10);
  });
  it("R4 no data anywhere: null, never zero", () => {
    const tree = [node("p", null), node("c", null, { parentId: "p" })];
    expect(rollupTree(tree).get("p")!.rollup).toBeNull();
    expect(rollupTree(tree).get("p")!.confidence).toBeNull();
  });
  it("R5 a valid zero on the parent is data, not missing", () => {
    const tree = [node("p", 0), node("c", 8, { parentId: "p" })];
    expect(rollupTree(tree).get("p")!.rollup).toBeCloseTo(4.8, 10);
  });
  it("R6 valid zero children pull the rollup down legitimately", () => {
    const tree = [node("p", 7, { selfWeight: null }), node("a", 0, { parentId: "p" }), node("b", 0, { parentId: "p" })];
    expect(rollupTree(tree).get("p")!.rollup).toBeCloseTo(2.8, 10);
  });
  it("R7 a missing child is excluded from the importance denominator", () => {
    const tree = [node("p", 7, { selfWeight: null }), node("a", 9, { parentId: "p", importance: 2 }), node("c", null, { parentId: "p", importance: 2 })];
    expect(rollupTree(tree).get("p")!.rollup).toBeCloseTo(0.4 * 7 + 0.6 * 9, 10);
  });
  it("R10 explicit selfWeight 0 disables the parent; without children the result is null", () => {
    const withKids = [node("p", 7, { selfWeight: 0 }), node("a", 9, { parentId: "p", importance: 2 }), node("b", 5, { parentId: "p" })];
    expect(rollupTree(withKids).get("p")!.rollup).toBeCloseTo(23 / 3, 10);
    expect(rollupTree(withKids).get("p")!.confidence).toBeCloseTo(1, 10);
    const withoutKids = [node("p", 7, { selfWeight: 0 })];
    expect(rollupTree(withoutKids).get("p")!.rollup).toBeNull();
  });
  it("R11 explicit selfWeight 1 disables the children; without a parent the result is null", () => {
    const withKids = [node("p", 7, { selfWeight: 1, selfConfidence: 0.5 }), node("a", 9, { parentId: "p" }), node("b", 5, { parentId: "p" })];
    const result = rollupTree(withKids).get("p")!;
    expect(result.rollup).toBe(7);
    expect(result.confidence).toBe(0.5);
    const withoutParent = [node("p", null, { selfWeight: 1 }), node("a", 9, { parentId: "p" })];
    expect(rollupTree(withoutParent).get("p")!.rollup).toBeNull();
  });
  it("R12 explicit intermediate weights renormalize when one group has no data", () => {
    expect(rollupTree([node("p", 6.5, { selfWeight: 0.6 })]).get("p")!.rollup).toBe(6.5);
    const tree = [node("p", null, { selfWeight: 0.6 }), node("a", 9, { parentId: "p" })];
    expect(rollupTree(tree).get("p")!.rollup).toBe(9);
  });
  it("R13/R14 importance is normalized among eligible children and validated", () => {
    const tree = [node("p", 7, { selfWeight: null }), node("a", 9, { parentId: "p", importance: 0.5 }), node("b", 5, { parentId: "p", importance: 2 })];
    const wca = (0.5 * 9 + 2 * 5) / 2.5;
    expect(rollupTree(tree).get("p")!.rollup).toBeCloseTo(0.4 * 7 + 0.6 * wca, 10);
    expect(() => rollup(7, null, [{ importance: 0.4, value: 9 }])).toThrow(RangeError);
    expect(() => rollup(7, null, [{ importance: 2.1, value: 9 }])).toThrow(RangeError);
  });
  it("R15 nested hierarchy: grandparent -> parent -> two children, no double counting", () => {
    const tree = [
      node("gp", 6, { selfConfidence: 0.8 }),
      node("p", 7, { parentId: "gp", selfConfidence: 1 }),
      node("c1", 9, { parentId: "p", importance: 2, selfConfidence: 1 }),
      node("c2", 5, { parentId: "p", selfConfidence: 1 }),
    ];
    const results = rollupTree(tree);
    expect(results.get("p")!.rollup).toBeCloseTo(7.4, 10);
    expect(results.get("gp")!.rollup).toBeCloseTo(0.4 * 6 + 0.6 * 7.4, 10);
    expect(results.get("c1")!.contributionToParent).toBeCloseTo(3.6, 10);
    expect(results.get("c2")!.contributionToParent).toBeCloseTo(1.0, 10);
    expect(results.get("p")!.contributionToParent).toBeCloseTo(0.6 * 7.4, 10);
  });
  it("R16/R22 the first direct parent activity participates at the default weight (was invisible before)", () => {
    const before = [node("p", null), node("back", 8.8889, { parentId: "p" })];
    const after = [node("p", 6.6667, { selfConfidence: 0.3333 }), node("back", 8.8889, { parentId: "p" })];
    expect(rollupTree(before).get("p")!.rollup).toBeCloseTo(8.8889, 10);
    const afterRollup = rollupTree(after).get("p")!.rollup!;
    expect(afterRollup).toBeCloseTo(0.4 * 6.6667 + 0.6 * 8.8889, 10);
    expect(afterRollup).toBeLessThan(rollupTree(before).get("p")!.rollup!);
  });
  it("R18 confidence uses participation allocation coefficients, never score shares", () => {
    // Parent conf 0.33, child conf 1.0, both participating at 0.4/0.6.
    const tree = [node("p", 7, { selfConfidence: 0.33 }), node("c", 9, { parentId: "p", selfConfidence: 1 })];
    expect(rollupTree(tree).get("p")!.confidence).toBeCloseTo(0.4 * 0.33 + 0.6 * 1, 10);
  });
  it("R19 cycles are rejected safely", () => {
    const tree = [node("a", 5, { parentId: "b" }), node("b", 5, { parentId: "a" })];
    expect(() => rollupTree(tree)).toThrow(/cycle/);
  });
  it("R20 repeated calculations are deterministic", () => {
    const tree = [node("p", 7, { selfWeight: null }), node("a", 9, { parentId: "p", importance: 2 }), node("b", 5, { parentId: "p" })];
    const first = JSON.stringify(rollupTree(tree).get("p"));
    expect(JSON.stringify(rollupTree(tree).get("p"))).toBe(first);
  });
  it("R21 removing a child's data renormalizes the remaining child", () => {
    const before = [node("p", 7, { selfWeight: null }), node("a", 9, { parentId: "p", importance: 2 }), node("b", 5, { parentId: "p" })];
    const after = [node("p", 7, { selfWeight: null }), node("a", 9, { parentId: "p", importance: 2 }), node("b", null, { parentId: "p" })];
    expect(rollupTree(before).get("p")!.rollup).toBeCloseTo(7.4, 10);
    expect(rollupTree(after).get("p")!.rollup).toBeCloseTo(8.2, 10);
  });
  it("stale indicators: hasStaleContributor is OR, allContributorsStale is AND, over participants only", () => {
    const bothFresh = [node("p", 7, { selfStale: false }), node("c", 8, { parentId: "p", selfStale: false })];
    expect(rollupTree(bothFresh).get("p")!.hasStaleContributor).toBe(false);
    expect(rollupTree(bothFresh).get("p")!.allContributorsStale).toBe(false);
    const parentStale = [node("p", 7, { selfStale: true }), node("c", 8, { parentId: "p", selfStale: false })];
    expect(rollupTree(parentStale).get("p")!.hasStaleContributor).toBe(true);
    expect(rollupTree(parentStale).get("p")!.allContributorsStale).toBe(false);
    const childStale = [node("p", 7, { selfStale: false }), node("c", 8, { parentId: "p", selfStale: true })];
    expect(rollupTree(childStale).get("p")!.hasStaleContributor).toBe(true);
    expect(rollupTree(childStale).get("p")!.allContributorsStale).toBe(false);
    const bothStale = [node("p", 7, { selfStale: true }), node("c", 8, { parentId: "p", selfStale: true })];
    expect(rollupTree(bothStale).get("p")!.allContributorsStale).toBe(true);
    const parentOnlyStale = [node("p", 7, { selfStale: true, selfWeight: 1 })];
    expect(rollupTree(parentOnlyStale).get("p")!.hasStaleContributor).toBe(true);
    expect(rollupTree(parentOnlyStale).get("p")!.allContributorsStale).toBe(true);
    const childOnly = [node("p", null, { selfConfidence: null }), node("c", 8, { parentId: "p", selfStale: true })];
    expect(rollupTree(childOnly).get("p")!.hasStaleContributor).toBe(true);
    expect(rollupTree(childOnly).get("p")!.allContributorsStale).toBe(true);
  });
  it("expired data (selfTrend null) is excluded and renormalizes, exactly like missing data", () => {
    const tree = [node("p", null), node("a", 9, { parentId: "p", importance: 2 }), node("b", 5, { parentId: "p", importance: 1 })];
    expect(rollupTree(tree).get("p")!.rollup).toBeCloseTo(23 / 3, 10);
    expect(rollupTree(tree).get("p")!.hasStaleContributor).toBe(false);
  });
  it("resolveSelfWeight keeps the dynamic default and validates explicit values", () => {
    expect(resolveSelfWeight(null)).toBe(0.4);
    expect(resolveSelfWeight(0)).toBe(0);
    expect(resolveSelfWeight(1)).toBe(1);
    expect(() => resolveSelfWeight(-0.1)).toThrow(RangeError);
    expect(() => resolveSelfWeight(1.1)).toThrow(RangeError);
  });
});
