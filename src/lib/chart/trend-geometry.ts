// Pure geometry for the trend line chart. Days without data are absent: they get no point, and long
// stretches between observations are drawn dashed so a straight line never implies measurements.
import { addDays, daysBetween } from "@/lib/scoring/dates";
import type { Granularity } from "@/lib/scoring/aggregate";

export type TrendInputPoint = { localDate: string; trendScore: number; dailyScore: number | null };
export type TrendDrawPoint = { x: number; y: number; dailyY: number | null; localDate: string; trendScore: number; dailyScore: number | null };
export type TrendSegment = { path: string; dashed: boolean };

export type TrendGeometry = {
  /** The window actually drawn; narrower than the requested one when the data does not fill it. */
  domain: { from: string; to: string };
  points: TrendDrawPoint[];
  segments: TrendSegment[];
  yTicks: { value: number; y: number }[];
  xTicks: { localDate: string; label: string; x: number; anchor: "start" | "middle" | "end" }[];
  /** Vertical markers where a field setting changed, so a score change can be read against a difficulty change. */
  markers: { localDate: string; x: number; kind: string }[];
};

/** Longest gap (in days) that is still drawn as a solid connection. */
const SOLID_GAP_DAYS: Record<Granularity, number> = { day: 3, week: 14, month: 62 };

/**
 * Extra room around the data, in days, per granularity. A single observation must not be pinned to the
 * very edge of the plot: it gets a few days of breathing room on each side.
 */
const BREATHING_DAYS: Record<Granularity, number> = { day: 3, week: 10, month: 45 };

/** How many x labels the axis can carry before they collide. */
const MAX_X_TICKS = 6;

/**
 * One closed path for the area under the trend line. Concatenating the segment sub-paths would leave
 * stray diagonals, because each `M…L…` pair is its own sub-path and the fill closes them independently.
 */
export function trendAreaPath(points: readonly TrendDrawPoint[], baselineY: number): string | null {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || points.length < 2) return null;
  const top = points.map((p) => `L${p.x} ${p.y}`).join(" ");
  return `M${first.x} ${first.y} ${top} L${last.x} ${baselineY} L${first.x} ${baselineY} Z`;
}

const fmt = (n: number) => Number(n.toFixed(2));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A compact axis label. Days are unpadded ("4 Dec", not "04 Dec") — the leading zero only adds noise. */
function shortDate(localDate: string, granularity: Granularity): string {
  const [year, month, day] = localDate.split("-") as [string, string, string];
  const monthName = MONTHS[Number(month) - 1] ?? month;
  if (granularity === "month") return `${monthName} ${year}`;
  return `${String(Number(day))} ${monthName}`;
}

/**
 * The window to draw. The requested range is a ceiling, never a minimum: with five days of history the
 * chart shows those five days instead of squeezing them into the last 3% of a half-year axis. When there
 * is no data at all the requested range is kept, so the empty state still shows a sensible calendar.
 */
export function trendDomain(input: {
  requested: { from: string; to: string };
  points: readonly TrendInputPoint[];
  granularity: Granularity;
}): { from: string; to: string } {
  const { requested, points, granularity } = input;
  if (points.length === 0) return requested;
  const dates = points.map((p) => p.localDate).sort();
  const first = dates[0] as string;
  const last = dates[dates.length - 1] as string;
  // Breathing room must stay small relative to the data itself: a fixed 45 days of padding around two
  // observations would push them into the right corner and undo the whole point of fitting the window.
  const observed = daysBetween(first, last);
  const pad = Math.max(1, Math.min(BREATHING_DAYS[granularity], Math.ceil(observed / 4)));
  const from = addDays(first, -pad) > requested.from ? addDays(first, -pad) : requested.from;
  const to = addDays(last, pad) < requested.to ? addDays(last, pad) : requested.to;
  // A domain must still be wide enough to be readable; a single day collapses to one pixel of width.
  if (from >= to) return requested;
  return { from, to };
}

export function buildTrendGeometry(input: {
  points: readonly TrendInputPoint[];
  domain: { from: string; to: string };
  granularity: Granularity;
  markers?: readonly { localDate: string; kind: string }[];
  width: number;
  height: number;
  padding: { left: number; right: number; top: number; bottom: number };
}): TrendGeometry {
  const { width, height, padding } = input;
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const inRequested = input.points.filter((p) => p.localDate >= input.domain.from && p.localDate <= input.domain.to);
  const domain = trendDomain({ requested: input.domain, points: inRequested, granularity: input.granularity });
  const span = daysBetween(domain.from, domain.to);

  const xOf = (localDate: string) => (span <= 0 ? padding.left + innerW / 2 : padding.left + (daysBetween(domain.from, localDate) / span) * innerW);
  const yOf = (value: number) => padding.top + innerH - (Math.min(Math.max(value, 0), 10) / 10) * innerH;

  const points: TrendDrawPoint[] = inRequested.map((p) => ({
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

  // Evenly spaced labels across the drawn window: six labels over five days would collide, one label
  // would say nothing. The count follows the span so the axis stays readable at every zoom level.
  const step = Math.max(1, Math.ceil(span / (MAX_X_TICKS - 1)));
  const tickDates: string[] = [];
  for (let day = 0; day <= span; day += step) tickDates.push(addDays(domain.from, day));
  if (tickDates[tickDates.length - 1] !== domain.to) tickDates.push(domain.to);

  // Coarse granularities map several tick dates onto the same month name ("Oct 2026" twice). Keep the first
  // occurrence of each label so the axis never repeats itself.
  const seen = new Set<string>();
  const distinct = tickDates.filter((localDate) => {
    const label = shortDate(localDate, input.granularity);
    if (seen.has(label)) return false;
    seen.add(label);
    return true;
  });
  const xTicks = distinct.slice(0, MAX_X_TICKS + 1).map((localDate, index, all) => ({
    localDate,
    label: shortDate(localDate, input.granularity),
    x: fmt(xOf(localDate)),
    anchor: (index === 0 ? "start" : index === all.length - 1 ? "end" : "middle") as "start" | "middle" | "end",
  }));

  return {
    domain,
    points,
    segments,
    yTicks: [0, 2, 4, 6, 8, 10].map((value) => ({ value, y: fmt(yOf(value)) })),
    xTicks,
    markers: (input.markers ?? [])
      .filter((m) => m.localDate >= domain.from && m.localDate <= domain.to)
      .map((m) => ({ localDate: m.localDate, kind: m.kind, x: fmt(xOf(m.localDate)) })),
  };
}
