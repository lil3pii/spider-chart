import type { TrendResponse } from "@/contracts/scoring";
import { buildTrendGeometry, trendAreaPath } from "@/lib/chart/trend-geometry";
import { t } from "@/lib/i18n/t";
import type { Granularity } from "@/lib/scoring";

type Props = { trend: TrendResponse; granularity: Granularity; range: { from: string; to: string } };

type MarkerKind = "difficulty" | "goal" | "importance" | "schedule";
const pointTitle = (date: string, score: number) => `${date}: ${score.toFixed(1)}`;

const WIDTH = 640;
const HEIGHT = 260;
// The right padding leaves room for the newest point and its label: data usually ends today, so the
// last marker would otherwise sit flush against the plot edge.
const PADDING = { left: 34, right: 34, top: 16, bottom: 30 };

export function TrendChart({ trend, granularity, range }: Props) {
  const geometry = buildTrendGeometry({
    points: trend.points,
    domain: range,
    granularity,
    width: WIDTH,
    height: HEIGHT,
    padding: PADDING,
    markers: trend.settingsChanges,
  });

  if (geometry.points.length === 0) return <p className="text-fg-muted">{t("trend.empty")}</p>;

  // The axis labels the window actually drawn, which may be narrower than the requested range.
  const shownFrom = geometry.domain.from;
  const shownTo = geometry.domain.to;

  return (
    <figure>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="block h-auto w-full"
        role="img"
        aria-label={t("trend.aria", { from: shownFrom, to: shownTo })}
      >
        {/* Baseline band around the neutral 5: everything above the dashed middle is "better than neutral". */}
        <rect
          x={PADDING.left}
          y={PADDING.top}
          width={WIDTH - PADDING.left - PADDING.right}
          height={(HEIGHT - PADDING.top - PADDING.bottom) / 2}
          className="fill-primary"
          opacity="0.04"
        />
        {geometry.yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={PADDING.left}
              x2={WIDTH - PADDING.right}
              y1={tick.y}
              y2={tick.y}
              className={tick.value === 5 ? "stroke-fg-muted" : "stroke-line"}
              strokeWidth={tick.value === 5 ? 1 : 1}
              strokeDasharray={tick.value === 5 ? "4 3" : undefined}
              strokeOpacity={tick.value === 5 ? 0.5 : 1}
            />
            <text x={PADDING.left - 6} y={tick.y} textAnchor="end" dominantBaseline="middle" className="fill-fg-muted text-[11px]">
              {tick.value}
            </text>
          </g>
        ))}

        {/* One vertical guide per settings change. */}
        {geometry.markers.map((marker) => (
          <g key={`${marker.localDate}-${marker.kind}`}>
            <title>{t(`trend.marker.${marker.kind as MarkerKind}` as const)}</title>
            <line
              x1={marker.x}
              x2={marker.x}
              y1={PADDING.top}
              y2={HEIGHT - PADDING.bottom}
              className="stroke-fg-muted"
              strokeWidth={1}
              strokeDasharray="2 3"
              strokeOpacity={0.7}
            />
          </g>
        ))}

        {/* Area under the trend line, so the direction reads at a glance. */}
        {(() => {
          const area = trendAreaPath(geometry.points, HEIGHT - PADDING.bottom);
          return area ? <path d={area} className="fill-primary" opacity="0.10" stroke="none" /> : null;
        })()}

        {geometry.segments.map((segment, index) => (
          <path key={index} d={segment.path} className="fill-none stroke-primary" strokeWidth={2.2} strokeDasharray={segment.dashed ? "5 4" : undefined} strokeLinecap="round" />
        ))}

        {geometry.points.map((point) => (
          <g key={point.localDate}>
            <title>{pointTitle(point.localDate, point.trendScore)}</title>
            {/* The day score, when it differs from the trend: hollow so the two never blur together. */}
            {point.dailyY !== null ? <circle cx={point.x} cy={point.dailyY} r={3.6} className="fill-surface-solid stroke-fg-muted" strokeWidth={1.6} /> : null}
            <circle cx={point.x} cy={point.y} r={4.4} className="fill-primary" stroke="var(--color-surface-solid)" strokeWidth={1.6} />
          </g>
        ))}

        {geometry.xTicks.map((tick) => (
          <text key={tick.localDate} x={tick.x} y={HEIGHT - 9} textAnchor={tick.anchor} className="fill-fg-muted text-[11px]">
            {tick.label}
          </text>
        ))}
      </svg>
      <figcaption className="mt-2 space-y-1 text-sm text-fg-muted">
        <p>{t("trend.legend.trend")} / {t("trend.legend.daily")}</p>
        <p>{t("trend.legend.gap")}</p>
        {geometry.markers.length > 0 ? <p>{t("trend.legend.marker")}</p> : null}
      </figcaption>
    </figure>
  );
}
