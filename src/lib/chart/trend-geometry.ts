// Pure geometry for the trend line chart. Days without data are absent: they get no point, and long
// stretches between observations are drawn dashed so a straight line never implies measurements.
import { daysBetween } from "@/lib/scoring/dates";
import type { Granularity } from "@/lib/scoring/aggregate";

export type TrendInputPoint = { localDate: string; trendScore: number; dailyScore: number | null };
export type TrendDrawPoint = { x: number; y: number; dailyY: number | null; localDate: string; trendScore: number; dailyScore: number | null };
export type TrendSegment = { path: string; dashed: boolean };

export type TrendGeometry = {
  points: TrendDrawPoint[];
  segments: TrendSegment[];
  yTicks: { value: number; y: number }[];
  xTicks: { localDate: string; x: number }[];
  /** Vertical markers where a field setting changed, so a score change can be read against a difficulty change. */
  markers: { localDate: string; x: number; kind: string }[];
};

/** Longest gap (in days) that is still drawn as a solid connection. */
const SOLID_GAP_DAYS: Record<Granularity, number> = { day: 3, week: 14, month: 62 };

const fmt = (n: number) => Number(n.toFixed(2));

export function buildTrendGeometry(input: {
  points: readonly TrendInputPoint[];
  domain: { from: string; to: string };
  granularity: Granularity;
  markers?: readonly { localDate: string; kind: string }[];
  width: number;
  height: number;
  padding: { left: number; right: number; top: number; bottom: number };
}): TrendGeometry {
  const { width, height, padding, domain } = input;
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const span = daysBetween(domain.from, domain.to);

  const xOf = (localDate: string) => (span <= 0 ? padding.left + innerW / 2 : padding.left + (daysBetween(domain.from, localDate) / span) * innerW);
  const yOf = (value: number) => padding.top + innerH - (Math.min(Math.max(value, 0), 10) / 10) * innerH;

  const inDomain = input.points.filter((p) => p.localDate >= domain.from && p.localDate <= domain.to);
  const points: TrendDrawPoint[] = inDomain.map((p) => ({
    x: fmt(xOf(p.localDate)),
    y: fmt(yOf(p.trendScore)),
    dailyY: p.dailyScore === null ? null : fmt(yOf(p.dailyScore)),
    localDate: p.localDate,
    trendScore: p.trendScore,
    dailyScore: p.dailyScore,
  }));

  const segments: TrendSegment[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as TrendDrawPoint;
    const b = points[i] as TrendDrawPoint;
    segments.push({
      path: `M${a.x} ${a.y} L${b.x} ${b.y}`,
      dashed: daysBetween(a.localDate, b.localDate) > SOLID_GAP_DAYS[input.granularity],
    });
  }

  return {
    points,
    segments,
    yTicks: [0, 2, 4, 6, 8, 10].map((value) => ({ value, y: fmt(yOf(value)) })),
    xTicks: [domain.from, domain.to].map((localDate) => ({ localDate, x: fmt(xOf(localDate)) })),
    markers: (input.markers ?? [])
      .filter((m) => m.localDate >= domain.from && m.localDate <= domain.to)
      .map((m) => ({ localDate: m.localDate, kind: m.kind, x: fmt(xOf(m.localDate)) })),
  };
}
