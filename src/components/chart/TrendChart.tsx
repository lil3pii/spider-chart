import type { TrendResponse } from "@/contracts/scoring";
import { buildTrendGeometry } from "@/lib/chart/trend-geometry";
import { t } from "@/lib/i18n/t";
import type { Granularity } from "@/lib/scoring";

type Props = { trend: TrendResponse; granularity: Granularity; range: { from: string; to: string } };

type MarkerKind = "difficulty" | "goal" | "importance" | "schedule";
const pointTitle = (date: string, score: number) => `${date}: ${score.toFixed(1)}`;

const WIDTH = 560;
const HEIGHT = 240;
const PADDING = { left: 34, right: 12, top: 12, bottom: 28 };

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

  return (
    <figure>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-auto w-full" role="img" aria-label={t("trend.aria", { from: range.from, to: range.to })}>
        {geometry.yTicks.map((tick) => (
          <g key={tick.value}>
            <line x1={PADDING.left} x2={WIDTH - PADDING.right} y1={tick.y} y2={tick.y} className="stroke-line" strokeWidth={1} />
            <text x={PADDING.left - 6} y={tick.y} textAnchor="end" dominantBaseline="middle" className="fill-fg-muted text-[11px]">
              {tick.value}
            </text>
          </g>
        ))}
        {geometry.xTicks.map((tick, index) => (
          <text key={tick.localDate} x={tick.x} y={HEIGHT - 8} textAnchor={index === 0 ? "start" : "end"} className="fill-fg-muted text-[11px]">
            {tick.localDate}
          </text>
        ))}
        {geometry.markers.map((marker) => (
          <g key={`${marker.localDate}-${marker.kind}`}>
            <title>{t(`trend.marker.${marker.kind as MarkerKind}` as const)}</title>
            <line x1={marker.x} x2={marker.x} y1={PADDING.top} y2={HEIGHT - PADDING.bottom} className="stroke-fg-muted" strokeWidth={1} strokeDasharray="2 3" />
          </g>
        ))}
        {geometry.segments.map((segment, index) => (
          <path key={index} d={segment.path} className="fill-none stroke-primary" strokeWidth={2} strokeDasharray={segment.dashed ? "5 4" : undefined} />
        ))}
        {geometry.points.map((point) => (
          <g key={point.localDate}>
            <title>{pointTitle(point.localDate, point.trendScore)}</title>
            {point.dailyY !== null ? <circle cx={point.x} cy={point.dailyY} r={3} className="fill-surface stroke-fg-muted" strokeWidth={1.5} /> : null}
            <circle cx={point.x} cy={point.y} r={3.5} className="fill-primary" />
          </g>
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
