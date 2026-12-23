// Pure radar geometry (no React, no DOM) so the drawing math is unit tested. Axis 0 points up; axes run clockwise.
export type Point = { x: number; y: number };

export const SCALE_MAX = 10;
/** The neutral baseline: a field with no data is drawn here, and the ring itself is emphasised. */
export const BASELINE = 5;

/**
 * Rings drawn on the chart. The step is small on the default 0..10 scale so scores can be read off the
 * grid rather than guessed from three lines. In the 0..10 default scale only the labelled rings are
 * counted; above it the step grows with the scale so the grid stays readable.
 */
export function ringValues(scaleMax: number): number[] {
  const safeMax = Number.isFinite(scaleMax) && scaleMax > 0 ? scaleMax : SCALE_MAX;
  // 0..10 → a ring every 1 point (10 rings); larger scales → a ring every safeMax/10 points.
  const step = safeMax <= SCALE_MAX + 1e-9 ? 1 : Number((safeMax / 10).toFixed(4));
  const values: number[] = [];
  for (let value = step; value <= safeMax + 1e-9; value += step) values.push(Number(value.toFixed(4)));
  return values;
}

export function axisAngle(index: number, count: number): number {
  return -Math.PI / 2 + (2 * Math.PI * index) / count;
}

export function pointAt(center: Point, radius: number, angle: number): Point {
  return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
}

/** Radius for a value on a 0..scaleMax scale; out-of-range input is clamped, never extrapolated. */
export function valueRadius(value: number, maxRadius: number, scaleMax = SCALE_MAX): number {
  const top = Number.isFinite(scaleMax) && scaleMax > 0 ? scaleMax : SCALE_MAX;
  return (Math.min(Math.max(value, 0), top) / top) * maxRadius;
}

export type LabelAnchor = "start" | "middle" | "end";

export type RadarGeometry = {
  axes: { index: number; angle: number; end: Point; label: Point; anchor: LabelAnchor }[];
  rings: { value: number; path: string; isBaseline: boolean; isTop: boolean }[];
  /**
   * One entry per axis. `point` is always a position: a field without data sits on the neutral
   * baseline, never on the rim. `hasData` drives how it is drawn (solid dot vs hollow marker).
   * `spoke` is the dashes line from the centre to `point`, so every field can be traced from the
   * middle outwards ring by ring — the spider-web reading the chart is meant to offer.
   */
  points: { point: Point; hasData: boolean; spoke: string }[];
  /** How the data is drawn: a filled polygon needs 3+ fields with data. */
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
  /** Top of the scale (10 by default; grows only when every field is pinned at the ceiling). */
  scaleMax?: number;
  /** The neutral baseline drawn as the strongest ring (5 in scoring-v2). */
  baseline?: number;
}): RadarGeometry {
  const { values, center, radius } = input;
  const scaleMax = input.scaleMax && input.scaleMax > 0 ? input.scaleMax : SCALE_MAX;
  const baseline = input.baseline ?? BASELINE;
  const count = values.length;
  const labelRadius = radius + (input.labelOffset ?? 22);

  const axes = values.map((_, index) => {
    const angle = axisAngle(index, count);
    const cos = Math.cos(angle);
    const anchor: LabelAnchor = cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle";
    return { index, angle, end: pointAt(center, radius, angle), label: pointAt(center, labelRadius, angle), anchor };
  });

  const rings = ringValues(scaleMax).map((value) => ({
    value,
    path: toPath(values.map((_, i) => pointAt(center, valueRadius(value, radius, scaleMax), axisAngle(i, count))), true),
    isBaseline: Math.abs(value - baseline) < 1e-9,
    isTop: Math.abs(value - scaleMax) < 1e-9,
  }));

  const points = values.map((value, i) => {
    const point = pointAt(center, valueRadius(value === null ? baseline : value, radius, scaleMax), axisAngle(i, count));
    return { point, hasData: value !== null, spoke: toPath([center, point], false) };
  });

  // Only real data forms the shape: a field with no data must not pretend to be a score.
  const present = points.filter((p) => p.hasData).map((p) => p.point);
  if (present.length >= 3) return { axes, rings, points, shape: "polygon", path: toPath(present, true) };
  if (present.length === 2) return { axes, rings, points, shape: "line", path: toPath(present, false) };
  return { axes, rings, points, shape: present.length === 1 ? "points" : "none", path: null };
}
