// Pure radar geometry (no React, no DOM) so the drawing math is unit tested. Axis 0 points up; axes run clockwise.
export type Point = { x: number; y: number };

export const SCALE_MAX = 10;
export const RING_VALUES = [2, 4, 6, 8, 10] as const;

export function axisAngle(index: number, count: number): number {
  return -Math.PI / 2 + (2 * Math.PI * index) / count;
}

export function pointAt(center: Point, radius: number, angle: number): Point {
  return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
}

/** Radius for a 0-10 value; out-of-range input is clamped, never extrapolated. */
export function valueRadius(value: number, maxRadius: number): number {
  return (Math.min(Math.max(value, 0), SCALE_MAX) / SCALE_MAX) * maxRadius;
}

export type LabelAnchor = "start" | "middle" | "end";

export type RadarGeometry = {
  axes: { index: number; angle: number; end: Point; label: Point; anchor: LabelAnchor }[];
  rings: { value: number; path: string }[];
  /** One entry per axis; null where the field has no data (rendered as a gap, never as zero). */
  points: (Point | null)[];
  /** How the data is drawn: a filled polygon needs 3+ data points. */
  shape: "polygon" | "line" | "points" | "none";
  path: string | null;
};

const fmt = (n: number) => Number(n.toFixed(2));
const toPath = (pts: Point[], close: boolean) =>
  pts.map((p, i) => `${i === 0 ? "M" : "L"}${fmt(p.x)} ${fmt(p.y)}`).join(" ") + (close ? " Z" : "");

export function buildRadarGeometry(input: {
  values: readonly (number | null)[];
  center: Point;
  radius: number;
  labelOffset?: number;
}): RadarGeometry {
  const { values, center, radius } = input;
  const count = values.length;
  const labelRadius = radius + (input.labelOffset ?? 22);

  const axes = values.map((_, index) => {
    const angle = axisAngle(index, count);
    const cos = Math.cos(angle);
    const anchor: LabelAnchor = cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle";
    return { index, angle, end: pointAt(center, radius, angle), label: pointAt(center, labelRadius, angle), anchor };
  });

  const rings = RING_VALUES.map((value) => ({
    value,
    path: toPath(values.map((_, i) => pointAt(center, valueRadius(value, radius), axisAngle(i, count))), true),
  }));

  const points = values.map((value, i) =>
    value === null ? null : pointAt(center, valueRadius(value, radius), axisAngle(i, count)),
  );
  const present = points.filter((p): p is Point => p !== null);

  if (present.length >= 3) return { axes, rings, points, shape: "polygon", path: toPath(present, true) };
  if (present.length === 2) return { axes, rings, points, shape: "line", path: toPath(present, false) };
  return { axes, rings, points, shape: present.length === 1 ? "points" : "none", path: null };
}
