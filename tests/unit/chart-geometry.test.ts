import { describe, expect, it } from "vitest";
import { axisAngle, buildRadarGeometry, pointAt, valueRadius } from "@/lib/chart/geometry";

const center = { x: 200, y: 200 };
const near = (a: number, b: number) => expect(Math.abs(a - b) < 1e-9).toBe(true);

describe("radar geometry", () => {
  it("puts axis 0 at the top and runs clockwise", () => {
    const top = pointAt(center, 100, axisAngle(0, 4));
    const right = pointAt(center, 100, axisAngle(1, 4));
    near(top.x, 200); near(top.y, 100);
    near(right.x, 300); near(right.y, 200);
  });
  it("maps 0-10 onto the radius and clamps instead of extrapolating", () => {
    expect(valueRadius(0, 100)).toBe(0);
    expect(valueRadius(5, 100)).toBe(50);
    expect(valueRadius(10, 100)).toBe(100);
    expect(valueRadius(12, 100)).toBe(100);
    expect(valueRadius(-3, 100)).toBe(0);
  });
  it("draws a polygon for three or more data points", () => {
    const g = buildRadarGeometry({ values: [10, 10, 10, 10], center, radius: 100 });
    expect(g.shape).toBe("polygon");
    expect(g.path?.startsWith("M200 100")).toBe(true);
    expect(g.path?.endsWith("Z")).toBe(true);
  });
  it("leaves a gap for no data and never plots it as zero", () => {
    const g = buildRadarGeometry({ values: [8, null, 6, 7], center, radius: 100 });
    expect(g.points[1]).toBeNull();
    expect(g.shape).toBe("polygon");
    expect(g.path?.split("L").length).toBe(3); // three plotted points: one M and two L
    const zeroPlotted = buildRadarGeometry({ values: [8, 0, 6, 7], center, radius: 100 });
    expect(zeroPlotted.points[1]).not.toBeNull();
  });
  it("falls back to a line, a single point, or nothing when there is too little data", () => {
    expect(buildRadarGeometry({ values: [5, 6, null, null], center, radius: 100 }).shape).toBe("line");
    expect(buildRadarGeometry({ values: [5, null, null], center, radius: 100 }).shape).toBe("points");
    expect(buildRadarGeometry({ values: [null, null, null], center, radius: 100 }).shape).toBe("none");
  });
  it("produces five rings and one axis per value, with sensible label anchors", () => {
    const g = buildRadarGeometry({ values: [1, 2, 3, 4], center, radius: 100 });
    expect(g.rings).toHaveLength(5);
    expect(g.axes).toHaveLength(4);
    expect(g.axes.map((a) => a.anchor)).toEqual(["middle", "start", "middle", "end"]);
  });
});
