import { describe, expect, it } from "vitest";
import { applyMoves, buildTree, descendantIds, flattenTree, subtreeHeight } from "@/lib/fields/tree";
import { FIELD_PALETTE, paletteColor } from "@/lib/fields/palette";

const f = (id: string, parentId: string | null, sortOrder = 0, name = id) => ({ id, parentId, sortOrder, name });
const sample = [f("gym", null, 0), f("back", "gym", 1), f("biceps", "gym", 0), f("study", null, 1), f("deep", "back", 0)];

describe("field tree helpers", () => {
  it("builds an ordered tree", () => {
    const tree = buildTree(sample);
    expect(tree.map((t) => t.field.id)).toEqual(["gym", "study"]);
    expect(tree[0]!.children.map((c) => c.field.id)).toEqual(["biceps", "back"]);
  });
  it("flattens with depth", () => {
    expect(flattenTree(buildTree(sample)).map((x) => `${x.field.id}:${x.depth}`)).toEqual(["gym:0", "biceps:1", "back:1", "deep:2", "study:0"]);
  });
  it("treats a field whose parent is missing from the list as a root", () => {
    expect(buildTree([f("child", "archived-parent")]).map((t) => t.field.id)).toEqual(["child"]);
  });
  it("finds descendants and subtree height", () => {
    expect(descendantIds(sample, "gym").sort()).toEqual(["back", "biceps", "deep"]);
    expect(descendantIds(sample, "study")).toEqual([]);
    expect(subtreeHeight(sample, "gym")).toBe(2);
    expect(subtreeHeight(sample, "study")).toBe(0);
  });
  it("survives corrupt data with a cycle without hanging", () => {
    const loop = [f("a", "b"), f("b", "a")];
    expect(descendantIds(loop, "a")).toEqual(["b"]);
    expect(subtreeHeight(loop, "a")).toBeGreaterThanOrEqual(0);
  });
});

describe("applying moves", () => {
  it("accepts a valid re-parent and reports new depths", () => {
    const result = applyMoves(sample, [{ id: "study", parentId: "gym", sortOrder: 5 }], 5);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.depths.get("study")).toBe(1);
      expect(result.depths.get("deep")).toBe(2);
    }
  });
  it("rejects moving a field under its own descendant", () => {
    const result = applyMoves(sample, [{ id: "gym", parentId: "deep", sortOrder: 0 }], 5);
    expect(result).toEqual({ ok: false, reason: "cycle" });
  });
  it("rejects moving a field under itself", () => {
    expect(applyMoves(sample, [{ id: "study", parentId: "study", sortOrder: 0 }], 5)).toEqual({ ok: false, reason: "cycle" });
  });
  it("rejects exceeding the depth limit, counting the whole moved subtree", () => {
    const result = applyMoves(sample, [{ id: "gym", parentId: "study", sortOrder: 0 }], 2);
    expect(result).toEqual({ ok: false, reason: "too_deep" });
    expect(applyMoves(sample, [{ id: "gym", parentId: "study", sortOrder: 0 }], 3).ok).toBe(true);
  });
  it("rejects unknown ids", () => {
    expect(applyMoves(sample, [{ id: "nope", parentId: null, sortOrder: 0 }], 5)).toEqual({ ok: false, reason: "unknown_field" });
    expect(applyMoves(sample, [{ id: "gym", parentId: "nope", sortOrder: 0 }], 5)).toEqual({ ok: false, reason: "unknown_parent" });
  });
  it("evaluates several moves together", () => {
    // swap: a under b is fine only together with b becoming a root
    const tree = [f("a", null), f("b", "a")];
    expect(applyMoves(tree, [{ id: "b", parentId: null, sortOrder: 0 }, { id: "a", parentId: "b", sortOrder: 0 }], 5).ok).toBe(true);
    expect(applyMoves(tree, [{ id: "a", parentId: "b", sortOrder: 0 }], 5)).toEqual({ ok: false, reason: "cycle" });
  });
});

describe("palette", () => {
  it("has ten distinct colors and cycles", () => {
    expect(new Set(FIELD_PALETTE).size).toBe(10);
    expect(paletteColor(0)).toBe(paletteColor(10));
    expect(paletteColor(-1)).toBe(paletteColor(9));
  });
});
