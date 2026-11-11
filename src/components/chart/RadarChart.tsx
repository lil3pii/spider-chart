"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { RadarAxis } from "@/contracts/scoring";
import { interpolateValues, MORPH_MS } from "@/lib/chart/animation";
import { buildRadarGeometry } from "@/lib/chart/geometry";
import { t } from "@/lib/i18n/t";

type Props = { axes: RadarAxis[]; selectedId: string | null; onSelect: (fieldId: string) => void; reducedMotion?: "system" | "on" | "off" };

const SIZE = 440;
const CENTER = { x: SIZE / 2, y: SIZE / 2 };
const RADIUS = 140;
const LOW_CONFIDENCE = 0.6;

function shortName(name: string): string {
  return name.length > 16 ? `${name.slice(0, 15)}\u2026` : name;
}

/** The OS-level reduced-motion preference, live. */
function useOsReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * Animates between the previous and the next real score values with requestAnimationFrame. The
 * displayed values always start and end at actual database states. Interrupted morphs retarget from
 * the currently displayed frame; reduced motion or an axis change jumps straight to the new state.
 */
function useAnimatedValues(target: (number | null)[], idsKey: string, valueKey: string, allowed: boolean): (number | null)[] {
  const [display, setDisplay] = useState<(number | null)[]>(target);
  const latest = useRef({ target, display });
  latest.current = { target, display };
  const animate = allowed && display.length === target.length;
  useEffect(() => {
    const to = latest.current.target;
    const from = latest.current.display;
    if (!animate || !from.some((value, index) => value !== to[index])) {
      setDisplay(to);
      return;
    }
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.min(1, (now - startedAt) / MORPH_MS);
      setDisplay(interpolateValues(from, to, progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [idsKey, valueKey, animate]);
  return display;
}

export function RadarChart({ axes, selectedId, onSelect, reducedMotion = "system" }: Props) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const gradientId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const osReduced = useOsReducedMotion();
  // "on" forces reduced motion, "off" explicitly allows it, "system" follows the OS preference.
  const animateAllowed = reducedMotion === "on" ? false : reducedMotion === "off" ? true : !osReduced;
  const idsKey = axes.map((axis) => axis.fieldId).join("|");
  const valueKey = axes.map((axis) => (axis.rollupScore === null ? "n" : axis.rollupScore.toFixed(3))).join("|");
  const display = useAnimatedValues(
    axes.map((axis) => axis.rollupScore),
    idsKey,
    valueKey,
    animateAllowed,
  );
  const geometry = buildRadarGeometry({ values: display, center: CENTER, radius: RADIUS, labelOffset: 18 });
  const active = hoverId ?? selectedId;

  return (
    <div>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="mx-auto block h-auto w-full max-w-[34rem]"
        role="group"
        aria-label={t("chart.aria", { count: axes.length })}
      >
        <defs>
          <linearGradient id={`stroke-${gradientId}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" />
            <stop offset="100%" stopColor="var(--primary-deep)" />
          </linearGradient>
          <radialGradient id={`fill-${gradientId}`} cx="50%" cy="45%" r="62%">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--primary-deep)" stopOpacity="0.05" />
          </radialGradient>
          <radialGradient id={`shade-${gradientId}`} cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="var(--grid-core, var(--primary-deep))" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--grid-core, var(--primary-deep))" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Soft radial shade toward the center (grid-core token, falls back to the primary family) */}
        <circle cx={CENTER.x} cy={CENTER.y} r={RADIUS} fill={`url(#shade-${gradientId})`} />

        {geometry.rings.map((ring) => (
          <path key={ring.value} d={ring.path} className="fill-none stroke-line" strokeWidth={ring.value === 10 ? 1.5 : 1} />
        ))}
        {geometry.axes.map((axis) => (
          <line key={axis.index} x1={CENTER.x} y1={CENTER.y} x2={axis.end.x} y2={axis.end.y} className="stroke-line" strokeWidth={1} />
        ))}

        {/* Axis end dots + scale chips on the first axis (values 2..10 on the fixed 0-10 scale) */}
        {geometry.axes.map((axis) => (
          <circle key={`rim-${axis.index}`} cx={axis.end.x} cy={axis.end.y} r={2.4} className="fill-fg-muted opacity-50" />
        ))}
        {[2, 4, 6, 8, 10].map((value) => {
          const end = geometry.axes[0]?.end;
          if (!end) return null;
          const x = CENTER.x + ((end.x - CENTER.x) * value) / 10;
          const y = CENTER.y + ((end.y - CENTER.y) * value) / 10;
          return (
            <g key={`chip-${value}`} aria-hidden="true">
              <rect x={x - 11} y={y - 8} width={22} height={16} rx={6} className="fill-surface-solid stroke-line-soft" strokeWidth={1} />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="fill-fg-muted text-[9px] font-medium">{value}</text>
            </g>
          );
        })}

        {geometry.path && geometry.shape === "polygon" ? (
          <polygon points={geometry.path} className="draw" fill={`url(#fill-${gradientId})`} stroke={`url(#stroke-${gradientId})`} strokeWidth={2.2} strokeLinejoin="round" />
        ) : null}
        {geometry.path && geometry.shape === "line" ? (
          <polyline points={geometry.path} className="draw" fill="none" stroke={`url(#stroke-${gradientId})`} strokeWidth={2.2} strokeLinecap="round" />
        ) : null}
        <circle cx={CENTER.x} cy={CENTER.y} r={3.4} className="fill-accent" style={{ filter: "drop-shadow(0 0 6px var(--accent))" }} aria-hidden="true" />

        {axes.map((axis, index) => {
          const g = geometry.axes[index];
          const point = geometry.points[index];
          if (!g) return null;
          const isActive = active === axis.fieldId;
          const label =
            axis.rollupScore === null
              ? t("chart.axis.noData", { name: axis.name })
              : t("chart.axis.score", { name: axis.name, score: axis.rollupScore.toFixed(1) });
          const lowConfidence = axis.rollupScore !== null && axis.confidence < LOW_CONFIDENCE;
          // Axis without data: a hollow marker on the rim, so "no data" is never confused with a zero score.
          const marker = point ?? g.end;
          return (
            <g
              key={axis.fieldId}
              role="button"
              tabIndex={0}
              aria-label={label}
              aria-pressed={selectedId === axis.fieldId}
              className="cursor-pointer outline-none focus-visible:[&_circle]:stroke-ring"
              onClick={() => onSelect(axis.fieldId)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(axis.fieldId);
                }
              }}
              onMouseEnter={() => setHoverId(axis.fieldId)}
              onMouseLeave={() => setHoverId(null)}
              onFocus={() => setHoverId(axis.fieldId)}
              onBlur={() => setHoverId(null)}
            >
              <title>{label}</title>
              <circle cx={marker.x} cy={marker.y} r={16} fill="transparent" />
              {point ? <circle cx={marker.x} cy={marker.y} r={7.5} className="radar-halo fill-primary" opacity={isActive ? 0.4 : 0.3} aria-hidden="true" /> : null}
              <circle
                cx={marker.x}
                cy={marker.y}
                r={isActive ? 9 : 6}
                fill={point && !lowConfidence ? axis.color : "var(--color-surface-solid)"}
                stroke={axis.color}
                strokeWidth={point ? 2 : 2.5}
                strokeDasharray={point ? undefined : "3 2"}
                style={point && !lowConfidence ? { filter: "var(--glow-point)" } : undefined}
              />
              <text
                x={g.label.x}
                y={g.label.y}
                textAnchor={g.anchor}
                dominantBaseline="middle"
                className={`fill-fg text-[13px] ${isActive ? "font-semibold" : ""}`}
              >
                {shortName(axis.name)}
              </text>
            </g>
          );
        })}
      </svg>

      <table className="mt-4 w-full text-start text-sm">
        <thead>
          <tr className="text-fg-muted">
            <th scope="col" className="py-1 pe-2 text-start font-medium">{t("chart.table.field")}</th>
            <th scope="col" className="py-1 pe-2 text-start font-medium">{t("chart.table.score")}</th>
            <th scope="col" className="py-1 text-start font-medium">{t("chart.table.note")}</th>
          </tr>
        </thead>
        <tbody>
          {axes.map((axis) => (
            <tr key={axis.fieldId} className={`border-t border-line ${active === axis.fieldId ? "bg-surface-muted" : ""}`}>
              <th scope="row" className="py-1 pe-2 text-start font-normal">
                <span aria-hidden="true" className="me-2 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: axis.color }} />
                {axis.name}
              </th>
              <td className="py-1 pe-2">{axis.rollupScore === null ? t("chart.noData") : axis.rollupScore.toFixed(1)}</td>
              <td className="py-1 text-fg-muted">
                {axis.rollupScore !== null && axis.confidence < LOW_CONFIDENCE ? <span className="block">{t("chart.lowConfidence")}</span> : null}
                {axis.rollupScore !== null && axis.stale ? <span className="block">{t("chart.stale")}</span> : null}
                {axis.hasChildren ? <span className="block">{t("chart.hasChildren")}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
