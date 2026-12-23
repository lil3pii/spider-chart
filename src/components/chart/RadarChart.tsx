"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { RadarAxis } from "@/contracts/scoring";
import { interpolateValues, MORPH_MS } from "@/lib/chart/animation";
import { buildRadarGeometry } from "@/lib/chart/geometry";
import { GalaxyRing } from "@/components/chart/GalaxyRing";
import { t } from "@/lib/i18n/t";

type Props = {
  axes: RadarAxis[];
  selectedId: string | null;
  onSelect: (fieldId: string) => void;
  reducedMotion?: "system" | "on" | "off";
  /** Top of the scale; 10 normally, larger only when every field is pinned at the ceiling. */
  scaleMax?: number;
  /** The neutral baseline (5): drawn as the strongest ring so the centre reads as "neutral", not "zero". */
  baseline?: number;
};

const SIZE = 720;
const CENTER = { x: SIZE / 2, y: SIZE / 2 };
const RADIUS = 250;
const LABEL_OFFSET = 26;
const LOW_CONFIDENCE = 0.6;

/** Camera limits. 1 is the fitted view; beyond that the viewBox itself narrows (a real zoom, not a scale). */
const ZOOM_MIN = 1;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;

type Camera = { zoom: number; cx: number; cy: number };

function shortName(name: string): string {
  return name.length > 16 ? `${name.slice(0, 15)}\u2026` : name;
}

/** Keeps the camera inside the drawing, so zooming out never shows blank space around the chart. */
function clampCamera(camera: Camera): Camera {
  const view = SIZE / camera.zoom;
  const half = view / 2;
  return {
    zoom: camera.zoom,
    cx: Math.min(Math.max(camera.cx, half), SIZE - half),
    cy: Math.min(Math.max(camera.cy, half), SIZE - half),
  };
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

function ZoomButton({ label, glyph, onClick, disabled }: { label: string; glyph: string; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 place-items-center rounded-md border border-line bg-surface-solid/90 text-fg backdrop-blur transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span aria-hidden="true" className="text-base leading-none">{glyph}</span>
    </button>
  );
}

export function RadarChart({ axes, selectedId, onSelect, reducedMotion = "system", scaleMax = 10, baseline = 5 }: Props) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [camera, setCamera] = useState<Camera>({ zoom: 1, cx: CENTER.x, cy: CENTER.y });
  const [dragging, setDragging] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Drag state is a ref: pointermove fires far more often than React should re-render.
  const drag = useRef<{ px: number; py: number; camera: Camera; unitPerPx: number } | null>(null);
  const moved = useRef(false);
  // The wheel listener is attached once and reads the live camera through a ref, so it never has to be
  // re-bound on every zoom step. Synced in an effect: a ref must not be written during render.
  const cameraRef = useRef(camera);
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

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
  const geometry = buildRadarGeometry({ values: display, center: CENTER, radius: RADIUS, labelOffset: LABEL_OFFSET, scaleMax, baseline });
  const active = hoverId ?? selectedId;

  // Only the labelled rings get a chip: every whole point up to 10, then a comfortable subset above it.
  const chipEvery = scaleMax <= 10 ? 1 : Math.max(1, Math.round(scaleMax / 10));

  /** Client coordinates → drawing coordinates, using the live CTM (so it follows pan and zoom). */
  const toDrawingPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const point = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: point.x, y: point.y };
  }, []);

  /**
   * Zoom around a fixed drawing point. The viewBox narrows instead of the element being CSS-scaled, so
   * the browser re-renders the chart at the new scale: strokes stay crisp and the point under the
   * cursor stays under the cursor. That is what makes this read as a camera inside the chart rather
   * than a photograph being stretched.
   */
  const zoomAt = useCallback((target: { x: number; y: number }, nextZoom: number) => {
    setCamera((current) => {
      const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(nextZoom.toFixed(3))));
      if (Math.abs(zoom - current.zoom) < 0.001) return current;
      const oldView = SIZE / current.zoom;
      const originX = current.cx - oldView / 2;
      const originY = current.cy - oldView / 2;
      const nx = (target.x - originX) / oldView;
      const ny = (target.y - originY) / oldView;
      const newView = SIZE / zoom;
      return clampCamera({
        zoom,
        cx: target.x - nx * newView + newView / 2,
        cy: target.y - ny * newView + newView / 2,
      });
    });
  }, []);

  const zoomIn = () => zoomAt({ x: camera.cx, y: camera.cy }, camera.zoom + ZOOM_STEP);
  const zoomOut = () => zoomAt({ x: camera.cx, y: camera.cy }, camera.zoom - ZOOM_STEP);
  const resetView = () => setCamera({ zoom: 1, cx: CENTER.x, cy: CENTER.y });

  // Wheel zooms only once you are already inside the chart (or with Ctrl held), so the page still
  // scrolls normally over a chart that has not been entered.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      const inside = cameraRef.current.zoom > 1.001;
      if (!inside && !event.ctrlKey) return;
      event.preventDefault();
      const point = toDrawingPoint(event.clientX, event.clientY);
      if (!point) return;
      const factor = Math.exp(-event.deltaY * 0.0016);
      zoomAt(point, cameraRef.current.zoom * factor);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [toDrawingPoint, zoomAt]);

  function onPointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (camera.zoom <= 1.001) return;
    const rect = event.currentTarget.getBoundingClientRect();
    moved.current = false;
    drag.current = {
      px: event.clientX,
      py: event.clientY,
      camera,
      // Drawing units per rendered pixel at the current camera, captured once so the drag stays stable.
      unitPerPx: SIZE / camera.zoom / (rect.width || 1),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.px;
    const dy = event.clientY - state.py;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved.current = true;
    setCamera(
      clampCamera({
        zoom: state.camera.zoom,
        cx: state.camera.cx - dx * state.unitPerPx,
        cy: state.camera.cy - dy * state.unitPerPx,
      }),
    );
  }

  function endDrag(event: React.PointerEvent<SVGSVGElement>) {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  /** A drag that happens to start and end on a marker must not also select it. */
  function handleSelect(fieldId: string) {
    if (moved.current) return;
    onSelect(fieldId);
  }

  const view = SIZE / camera.zoom;
  const interactive = camera.zoom > 1.001;

  return (
    <div>
      {/* The stage: a floating object with its own light, not a rectangle drawn on the page. */}
      <div className="chart-stage">
        {/* Cosmos identity only (CSS hides it elsewhere): a slow spiral galaxy turning around the plot. */}
        <GalaxyRing />
        <div className="chart-aura" aria-hidden="true" />
        <div className="chart-orbit" aria-hidden="true" />

        <div className="absolute end-2 top-2 z-20 flex flex-col items-end gap-1" role="group" aria-label={t("chart.zoom.label")}>
          <ZoomButton label={t("chart.zoom.in")} glyph="+" onClick={zoomIn} disabled={camera.zoom >= ZOOM_MAX} />
          <ZoomButton label={t("chart.zoom.out")} glyph="−" onClick={zoomOut} disabled={camera.zoom <= ZOOM_MIN} />
          <ZoomButton label={t("chart.zoom.reset")} glyph="⟲" onClick={resetView} disabled={camera.zoom === 1} />
          <span aria-hidden="true" className="mt-0.5 rounded px-1 text-[10px] font-medium tabular-nums text-fg-muted">
            {t("chart.zoom.level", { value: Math.round(camera.zoom * 100) })}
          </span>
        </div>

        <div className="relative z-[1] mx-auto w-full overflow-hidden rounded-lg" style={{ maxWidth: "min(100%, 46rem)" }}>
          <svg
            ref={svgRef}
            viewBox={`${camera.cx - view / 2} ${camera.cy - view / 2} ${view} ${view}`}
            className="mx-auto block h-auto w-full"
            role="group"
            aria-label={t("chart.aria", { count: axes.length })}
            style={{ touchAction: interactive ? "none" : "auto", cursor: interactive ? (dragging ? "grabbing" : "grab") : "default" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <defs>
              {/* Design tokens are raw HSL triples (e.g. `258 88% 70%`), so they must be wrapped in hsl().
                  Passing `var(--chart-1)` straight to stopColor is an invalid colour and renders black. */}
              <linearGradient id={`stroke-${gradientId}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="hsl(var(--chart-1))" />
                <stop offset="100%" stopColor="hsl(var(--primary-deep))" />
              </linearGradient>
              <radialGradient id={`fill-${gradientId}`} cx="50%" cy="45%" r="62%">
                <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity="0.26" />
                <stop offset="100%" stopColor="hsl(var(--primary-deep))" stopOpacity="0.05" />
              </radialGradient>
              <radialGradient id={`shade-${gradientId}`} cx="50%" cy="46%" r="58%">
                <stop offset="0%" stopColor="hsl(var(--primary-deep))" stopOpacity="0.12" />
                <stop offset="100%" stopColor="hsl(var(--primary-deep))" stopOpacity="0" />
              </radialGradient>
            </defs>

            <circle cx={CENTER.x} cy={CENTER.y} r={RADIUS} fill={`url(#shade-${gradientId})`} />

            {geometry.rings.map((ring) => (
              <path
                key={ring.value}
                d={ring.path}
                className={ring.isBaseline ? "fill-none stroke-fg-muted" : "fill-none stroke-line"}
                strokeWidth={ring.isBaseline || ring.isTop ? 1.5 : 1}
                strokeOpacity={ring.isBaseline ? 0.5 : ring.isTop ? 1 : 0.55}
                strokeDasharray={ring.isBaseline ? "5 3" : undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {geometry.axes.map((axis) => (
              <line
                key={axis.index}
                x1={CENTER.x}
                y1={CENTER.y}
                x2={axis.end.x}
                y2={axis.end.y}
                className="stroke-line"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}

            {/* Dashed spoke from the centre to each field. It stops on the field's marker, which is also a
                corner of the shape above, so the two lines meet and the outline can be read per field. */}
            {geometry.points.map((slot, index) => (
              <path
                key={`spoke-${index}`}
                d={slot.spoke}
                className={active === axes[index]?.fieldId ? "fill-none stroke-accent" : "fill-none stroke-fg-muted"}
                strokeWidth={active === axes[index]?.fieldId ? 1.6 : 1}
                strokeOpacity={active === axes[index]?.fieldId ? 0.9 : 0.4}
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            ))}

            {geometry.axes.map((axis) => (
              <circle key={`rim-${axis.index}`} cx={axis.end.x} cy={axis.end.y} r={2.6} className="fill-fg-muted opacity-50" />
            ))}

            {/* Scale chips on the vertical axis; every ring is labelled on a 0-10 scale. */}
            {geometry.rings.map((ring) => {
              const end = geometry.axes[0]?.end;
              if (!end) return null;
              if (ring.value % chipEvery !== 0 && !ring.isTop) return null;
              const x = CENTER.x + ((end.x - CENTER.x) * ring.value) / scaleMax;
              const y = CENTER.y + ((end.y - CENTER.y) * ring.value) / scaleMax;
              const width = ring.value >= 10 ? 30 : 24;
              return (
                <g key={`chip-${ring.value}`} aria-hidden="true" style={{ pointerEvents: "none" }}>
                  <rect
                    x={x - width / 2}
                    y={y - 8}
                    width={width}
                    height={16}
                    rx={6}
                    className={ring.isBaseline ? "fill-surface-solid stroke-fg-muted" : "fill-surface-solid stroke-line-soft"}
                    strokeWidth={1}
                    strokeOpacity={ring.isBaseline ? 0.6 : 1}
                  />
                  <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="fill-fg-muted text-[10px] font-medium">
                    {ring.value}
                  </text>
                </g>
              );
            })}

            {/* The shape is a PATH, not a <polygon>: a polygon only understands "x,y" pairs, so handing it
                an "M… L…" string produced a mangled curve whose corners never touched the field markers.
                As a path the vertices sit exactly on each marker, so every spoke ends on a corner of the
                shape and the outline visibly changes as a field moves. */}
            {geometry.path && geometry.shape === "polygon" ? (
              <path
                d={geometry.path}
                className="radar-draw radar-shape"
                fill={`url(#fill-${gradientId})`}
                stroke={`url(#stroke-${gradientId})`}
                strokeWidth={2.4}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}
            {geometry.path && geometry.shape === "line" ? (
              <path d={geometry.path} className="radar-draw radar-shape" fill="none" stroke={`url(#stroke-${gradientId})`} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            ) : null}
            <circle cx={CENTER.x} cy={CENTER.y} r={3.6} className="fill-accent" style={{ filter: "drop-shadow(0 0 6px var(--accent))", pointerEvents: "none" }} aria-hidden="true" />

            {axes.map((axis, index) => {
              const g = geometry.axes[index];
              const slot = geometry.points[index];
              if (!g || !slot) return null;
              const isActive = active === axis.fieldId;
              const label =
                axis.rollupScore === null
                  ? t("chart.axis.noData", { name: axis.name })
                  : t("chart.axis.score", { name: axis.name, score: axis.rollupScore.toFixed(1) });
              const lowConfidence = axis.rollupScore !== null && axis.confidence < LOW_CONFIDENCE;
              const marker = slot.point;
              const hasData = slot.hasData;
              return (
                <g
                  key={axis.fieldId}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={selectedId === axis.fieldId}
                  className="cursor-pointer outline-none focus-visible:[&_circle]:stroke-ring"
                  onClick={() => handleSelect(axis.fieldId)}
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
                  {/* A wide transparent ribbon along the whole axis: clicking the marker, the label or anywhere
                      on the line into it selects the field. Without it the only hit target was an 18px circle,
                      so a click that landed on the axis line hit the grid instead of the field. */}
                  <line
                    x1={CENTER.x}
                    y1={CENTER.y}
                    x2={g.label.x}
                    y2={g.label.y}
                    stroke="transparent"
                    strokeWidth={26}
                    pointerEvents="stroke"
                  />
                  <circle cx={marker.x} cy={marker.y} r={18} fill="transparent" />
                  {hasData ? (
                    <circle cx={marker.x} cy={marker.y} r={9} className="radar-halo fill-primary" opacity={isActive ? 0.4 : 0.3} aria-hidden="true" />
                  ) : null}
                  <circle
                    cx={marker.x}
                    cy={marker.y}
                    r={isActive ? 10 : 7}
                    fill={hasData && !lowConfidence ? axis.color : "var(--color-surface-solid)"}
                    stroke={hasData ? axis.color : "var(--fg-muted, currentColor)"}
                    strokeWidth={hasData ? 2.2 : 2}
                    strokeDasharray={hasData ? undefined : "3 2"}
                    strokeOpacity={hasData ? 1 : 0.7}
                    style={hasData && !lowConfidence ? { filter: "var(--glow-point)" } : undefined}
                  />
                  <text
                    x={g.label.x}
                    y={g.label.y}
                    textAnchor={g.anchor}
                    dominantBaseline="middle"
                    className={`fill-fg text-[15px] ${isActive ? "font-semibold" : ""}`}
                    style={{ pointerEvents: "none" }}
                  >
                    {shortName(axis.name)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {interactive ? (
          <p className="mt-1 text-center text-[11px] text-fg-muted" aria-live="polite">{t("chart.zoom.pan")}</p>
        ) : (
          <p className="mt-1 text-center text-[11px] text-fg-muted/70">{t("chart.zoom.hint")}</p>
        )}
      </div>

      {/* Compact score ledger. Each row is the fastest path into that field: one click opens its panel
          instead of hunting for the marker on the chart. A thin bar carries the score visually, so the
          table reads at a glance without competing with the chart. */}
      <ul className="mt-4 space-y-1" aria-label={t("chart.table.field")}>
        {axes.map((axis) => {
          const isActive = active === axis.fieldId;
          const pct = axis.rollupScore === null ? 0 : Math.min(100, Math.max(0, (axis.rollupScore / 10) * 100));
          const notes: string[] = [];
          if (axis.rollupScore !== null && axis.confidence < LOW_CONFIDENCE) notes.push(t("chart.lowConfidence"));
          if (axis.rollupScore !== null && axis.stale) notes.push(t("chart.stale"));
          if (axis.hasChildren) notes.push(t("chart.hasChildren"));
          return (
            <li key={axis.fieldId}>
              <button
                type="button"
                onClick={() => onSelect(axis.fieldId)}
                onMouseEnter={() => setHoverId(axis.fieldId)}
                onMouseLeave={() => setHoverId(null)}
                aria-pressed={selectedId === axis.fieldId}
                className={`group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-1.5 text-start text-sm transition-colors ${isActive ? "bg-surface-muted" : "hover:bg-surface-muted/70"}`}
              >
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: axis.color, boxShadow: isActive ? `0 0 10px ${axis.color}` : undefined }} />
                <span className="min-w-0">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate">{axis.name}</span>
                    {notes.length > 0 ? <span className="truncate text-xs text-fg-muted">{notes.join(" · ")}</span> : null}
                  </span>
                  <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-inset">
                    <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: axis.rollupScore === null ? "transparent" : axis.color }} />
                  </span>
                </span>
                <span className="font-display text-base font-semibold tabular-nums">
                  {axis.rollupScore === null ? <span className="text-sm font-normal text-fg-muted">{t("chart.noData")}</span> : axis.rollupScore.toFixed(1)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
