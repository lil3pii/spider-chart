import { canMorph, easeOutCubic, interpolateValues } from "@/lib/chart/animation";
import { describe, expect, it } from "vitest";

describe("radar morph helpers", () => {
  it("eases monotonically and covers 0..1", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    let previous = -1;
    for (let step = 0; step <= 10; step++) {
      const value = easeOutCubic(step / 10);
      expect(value).toBeGreaterThanOrEqual(previous);
      expect(value).toBeLessThanOrEqual(1);
      previous = value;
    }
  });

  it("interpolates endpoints and stays inside the segment", () => {
    const from = [1, null, 4];
    const to = [3, 5, 4];
    expect(interpolateValues(from, to, 0)).toEqual([1, 5, 4]);
    expect(interpolateValues(from, to, 1)).toEqual([3, 5, 4]);
    const mid = interpolateValues(from, to, 0.5);
    expect(mid[0]).toBeGreaterThan(1);
    expect(mid[0]).toBeLessThan(3);
  });

  it("jumps indices where data appears or disappears, morphing only real value changes", () => {
    const from = [2, 8, null];
    const to = [6, null, 4];
    // easeOutCubic(0.5) = 0.875, so 2 + (6-2)*0.875 = 5.5.
    expect(interpolateValues(from, to, 0.5)).toEqual([5.5, null, 4]);
  });

  it("returns the target when the axis count changed", () => {
    const to = [1, 2];
    expect(interpolateValues([1, 2, 3], to, 0.5)).toBe(to);
  });

  it("allows a morph only for identical axes with a value change", () => {
    expect(canMorph(["a", "b"], ["a", "b"], [1, 2], [3, 2])).toBe(true);
    expect(canMorph(["a", "b"], ["b", "a"], [1, 2], [3, 2])).toBe(false);
    expect(canMorph(["a", "b"], ["a", "b"], [1, 2], [1, 2])).toBe(false);
    expect(canMorph(["a"], ["a", "b"], [1], [1, 2])).toBe(false);
  });
});
