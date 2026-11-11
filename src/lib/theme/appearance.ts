// Pure appearance helpers for Phase 8 customization (no DOM, no I/O): they convert the stored hex
// colors into CSS-ready HSL triplets, derive readable text colors, and validate that a chosen color
// stays readable on both theme surfaces. Used by the settings service, the fields service and tests.
export const SURFACE_LIGHT_HEX = "#ffffff";
export const SURFACE_DARK_HEX = hslToHex(215, 24, 13); // the --surface value of the dark theme block

/** Stored defaults (prisma UserSettings). When a setting still equals these, the CSS tokens rule. */
export const DEFAULT_PRIMARY = "#125BA6";
export const DEFAULT_SECONDARY = "#5B6B7F";

export function validHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function hexToRgb(hex: string): [number, number, number] {
  if (!validHex(hex)) throw new Error(`invalid hex color: ${hex}`);
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export function rgbToHex(rgb: [number, number, number]): string {
  return `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("")}`;
}

/** `#RRGGBB` → `"H S% L%"`, the format the design tokens use (`--primary: 213 80% 36%`). */
export function hexToHslTriplet(hex: string): string {
  const [r255, g255, b255] = hexToRgb(hex).map((c) => c / 255) as [number, number, number];
  const max = Math.max(r255, g255, b255);
  const min = Math.min(r255, g255, b255);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r255: h = ((g255 - b255) / d) % 6; break;
      case g255: h = (b255 - r255) / d + 2; break;
      default: h = (r255 - g255) / d + 4;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  return `${h} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function hslToHex(h: number, sPercent: number, lPercent: number): string {
  const s = sPercent / 100;
  const l = lPercent / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] =
    hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return rgbToHex([(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255]);
}

/** WCAG relative luminance of a hex color. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const channel = c / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colors, from 1 (same) to 21 (black/white). */
export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const [lighter, darker] = la >= lb ? [la, lb] : [lb, la];
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Text color for content placed on `hex`: white, or a near-black ink, whichever reaches 4.5:1.
 * White wins ties so the default accent palette keeps its current look.
 */
export function pickOnColor(hex: string): string {
  const ink = "#141a24";
  return contrastRatio(hex, "#ffffff") >= contrastRatio(hex, ink) ? "#ffffff" : ink;
}

/** Graphic colors (field colors, chart accents) need 3:1 against both theme surfaces (WCAG 1.4.11). */
export function isAccessibleOnSurfaces(hex: string): boolean {
  return (
    contrastRatio(hex, SURFACE_LIGHT_HEX) >= 3 &&
    contrastRatio(hex, SURFACE_DARK_HEX) >= 3
  );
}
