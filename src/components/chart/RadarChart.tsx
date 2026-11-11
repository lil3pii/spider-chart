"use client";
import { useEffect, useRef, useState } from "react";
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
        {geometry.rings.map((ring) => (
          <path key={ring.value} d={ring.path} className="fill-none stroke-line" strokeWidth={ring.value === 10 ? 1.5 : 1} />
        ))}
        {geometry.axes.map((axis) => (
          <line key={axis.index} x1={CENTER.x} y1={CENTER.y} x2={axis.end.x} y2={axis.end.y} className="stroke-line" strokeWidth={1} />
        ))}

        {geometry.path && geometry.shape === "polygon" ? (
          <path d={geometry.path} className="fill-primary/20 stroke-primary" strokeWidth={2} strokeLinejoin="round" />
        ) : null}
        {geometry.path && geometry.shape === "line" ? (
          <path d={geometry.path} className="fill-none stroke-primary" strokeWidth={2} />
        ) : null}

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
              <circle
                cx={marker.x}
                cy={marker.y}
                r={isActive ? 9 : 6}
                fill={point && !lowConfidence ? axis.color : "var(--color-surface)"}
                stroke={axis.color}
                strokeWidth={point ? 2 : 2.5}
                strokeDasharray={point ? undefined : "3 2"}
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
