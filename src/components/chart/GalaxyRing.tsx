// Galaxy ring for the Cosmos theme. A hand-drawn spiral galaxy — gloved dust ring, four spiral arms
// with brighter spines, a scatter of twinkling stars and a few big stars with cross flares — that sits
// *around* the radar chart (annulus mask: transparent from the centre out past the outer ring and its
// labels), so the plot itself stays clean and readable. Everything is deterministic (no Math.random at
// render) so server and client markup match. CSS drives the motion (globals.css, "Galaxy ring").
import type { CSSProperties } from "react";

const C = 360; // centre of the 720 viewBox == centre of the radar chart (RadarChart SIZE / 2)
const INNER_R = 296; // first radius the mask lets through: outside the outer ring and its labels (250 + 26)
const OUTER_R = 352;

/** Points of a spiral: angle sweeps by `sweep` degrees while the radius grows from r0 to r1. */
function spiralD(startDeg: number, sweep: number, r0: number, r1: number, steps = 40): string {
  const parts: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const r = r0 + (r1 - r0) * Math.pow(u, 0.9);
    const a = ((startDeg + sweep * u) * Math.PI) / 180;
    const x = C + Math.cos(a) * r;
    const y = C + Math.sin(a) * r;
    parts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return parts.join(" ");
}

type Arm = { d: string; width: number; opacity: number; paint: "gx-arm-a" | "gx-arm-b" | "gx-spine"; filter: "gx-soft" | "gx-soft-sm" };

// Two major arms on opposite sides, two shorter minor arms between them, and thin bright spines on
// the majors: enough asymmetry to read as a real spiral instead of a perfect pinwheel.
const ARMS: Arm[] = [
  { d: spiralD(-32, 205, INNER_R - 2, OUTER_R), width: 15, opacity: 0.62, paint: "gx-arm-a", filter: "gx-soft" },
  { d: spiralD(148, 200, INNER_R - 2, OUTER_R - 4), width: 13, opacity: 0.56, paint: "gx-arm-a", filter: "gx-soft" },
  { d: spiralD(74, 150, INNER_R + 6, OUTER_R - 8), width: 9, opacity: 0.44, paint: "gx-arm-b", filter: "gx-soft" },
  { d: spiralD(254, 146, INNER_R + 6, OUTER_R - 10), width: 8, opacity: 0.4, paint: "gx-arm-b", filter: "gx-soft" },
  { d: spiralD(-32, 205, INNER_R - 2, OUTER_R), width: 1.6, opacity: 0.72, paint: "gx-spine", filter: "gx-soft-sm" },
  { d: spiralD(148, 200, INNER_R - 2, OUTER_R - 4), width: 1.5, opacity: 0.66, paint: "gx-spine", filter: "gx-soft-sm" },
  { d: spiralD(74, 150, INNER_R + 6, OUTER_R - 8), width: 1.1, opacity: 0.5, paint: "gx-spine", filter: "gx-soft-sm" },
  { d: spiralD(254, 146, INNER_R + 6, OUTER_R - 10), width: 1.0, opacity: 0.46, paint: "gx-spine", filter: "gx-soft-sm" },
];

type Star = { x: number; y: number; r: number; delay: number; dur: number; o: number };

// Golden-angle scatter through the band between the two radii; the multipliers keep the values
// varied but fully deterministic.
const STARS: Star[] = Array.from({ length: 52 }, (_, i) => {
  const angle = (i * 137.508 + 11) * (Math.PI / 180);
  const band = (i * 29) % 100 / 100; // 0..1 across the ring
  const r = INNER_R + 4 + band * (OUTER_R - INNER_R - 12);
  return {
    x: Number((C + Math.cos(angle) * r).toFixed(1)),
    y: Number((C + Math.sin(angle) * r).toFixed(1)),
    r: Number((0.75 + ((i * 7) % 5) * 0.24).toFixed(2)),
    delay: -Number((((i * 13) % 31) / 10).toFixed(1)),
    dur: Number((2.6 + ((i * 3) % 5) * 0.55).toFixed(2)),
    o: Number((0.55 + ((i * 11) % 4) * 0.13).toFixed(2)),
  };
});

// A handful of brighter stars, each with a four-point flare: the eye needs a few anchors in the ring.
const BIG_STARS: { x: number; y: number; s: number; delay: number }[] = [
  { x: 142, y: 208, s: 1.05, delay: 0 },
  { x: 590, y: 486, s: 0.9, delay: -1.4 },
  { x: 505, y: 136, s: 0.8, delay: -2.2 },
  { x: 238, y: 556, s: 0.86, delay: -0.7 },
  { x: 628, y: 300, s: 0.66, delay: -1.9 },
  { x: 92, y: 402, s: 0.62, delay: -2.8 },
];

/** Four-point flare centred on the origin, scaled per star. */
function flare(s: number): string {
  return `M0 ${-7 * s} L${1.5 * s} ${-1.5 * s} L${7 * s} 0 L${1.5 * s} ${1.5 * s} L0 ${7 * s} L${-1.5 * s} ${1.5 * s} L${-7 * s} 0 L${-1.5 * s} ${-1.5 * s} Z`;
}

export function GalaxyRing() {
  return (
    <div className="chart-galaxy" aria-hidden="true">
      <div className="galaxy-arena">
        <svg className="galaxy-svg" viewBox="0 0 720 720" focusable="false" aria-hidden="true">
          <defs>
            {/* Annulus mask: nothing from the centre out past the radar, soft edges on both sides. */}
            <radialGradient id="gx-fade" cx="50%" cy="50%" r="50%">
              <stop offset="0.78" stopColor="#000" />
              <stop offset="0.845" stopColor="#6e6e6e" />
              <stop offset="0.89" stopColor="#fff" />
              <stop offset="0.955" stopColor="#fff" />
              <stop offset="1" stopColor="#000" />
            </radialGradient>
            <mask id="gx-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="720" height="720">
              <rect width="720" height="720" fill="url(#gx-fade)" />
            </mask>

            <linearGradient id="gx-arm-a" gradientUnits="userSpaceOnUse" x1="80" y1="560" x2="640" y2="160">
              <stop offset="0" stopColor="hsl(var(--secondary))" stopOpacity="0.75" />
              <stop offset="0.5" stopColor="hsl(var(--primary))" stopOpacity="0.85" />
              <stop offset="1" stopColor="hsl(var(--accent))" stopOpacity="0.85" />
            </linearGradient>
            <linearGradient id="gx-arm-b" gradientUnits="userSpaceOnUse" x1="640" y1="560" x2="80" y2="160">
              <stop offset="0" stopColor="hsl(var(--tertiary))" stopOpacity="0.75" />
              <stop offset="0.55" stopColor="hsl(var(--primary))" stopOpacity="0.7" />
              <stop offset="1" stopColor="hsl(var(--secondary))" stopOpacity="0.8" />
            </linearGradient>
            <radialGradient id="gx-dust" cx="50%" cy="50%" r="50%">
              <stop offset="0.76" stopColor="hsl(var(--primary))" stopOpacity="0" />
              <stop offset="0.86" stopColor="hsl(var(--primary))" stopOpacity="0.4" />
              <stop offset="0.93" stopColor="hsl(var(--secondary))" stopOpacity="0.3" />
              <stop offset="0.97" stopColor="hsl(var(--accent))" stopOpacity="0.18" />
              <stop offset="1" stopColor="hsl(var(--accent))" stopOpacity="0" />
            </radialGradient>
            <filter id="gx-soft" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="4.6" />
            </filter>
            <filter id="gx-soft-sm" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="1.3" />
            </filter>
            <filter id="gx-dust-blur" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="11" />
            </filter>
          </defs>

          <g mask="url(#gx-mask)">
            {/* Slow counter-rotating halo of dust, then the arms turning the other way at a third of the speed. */}
            <g className="gx-drift">
              <circle cx={C} cy={C} r="322" fill="none" stroke="url(#gx-dust)" strokeWidth="28" filter="url(#gx-dust-blur)" />
              <circle cx={C} cy={C} r="338" fill="none" stroke="hsl(var(--accent) / 0.35)" strokeWidth="2" strokeDasharray="1 14" strokeLinecap="round" opacity="0.55" />
            </g>
            <g className="gx-spin">
              {ARMS.map((arm, index) => (
                <path
                  key={index}
                  d={arm.d}
                  className={`gx-arm gx-arm-${index % 4}`}
                  fill="none"
                  stroke={`url(#${arm.paint})`}
                  strokeWidth={arm.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={arm.opacity}
                  filter={`url(#${arm.filter})`}
                />
              ))}
            </g>
            <g className="gx-stars">
              {STARS.map((star, index) => (
                <circle
                  key={index}
                  className="gx-star"
                  cx={star.x}
                  cy={star.y}
                  r={star.r}
                  style={{ animationDelay: `${star.delay}s`, animationDuration: `${star.dur}s`, "--gx-o": star.o } as CSSProperties}
                />
              ))}
            </g>
            <g className="gx-bigstars">
              {BIG_STARS.map((star, index) => (
                <g key={index} transform={`translate(${star.x} ${star.y})`}>
                  <path className="gx-bigstar" d={flare(star.s)} style={{ animationDelay: `${star.delay}s` }} />
                </g>
              ))}
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
