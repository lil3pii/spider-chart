#!/usr/bin/env node
// Verifies WCAG contrast for EVERY theme × mode combination in src/app/tokens.css (REQ-UI-03,
// Phase 10: "verify contrast separately for every theme and appearance mode"). No dependencies.
// Surfaces may carry alpha (glass): translucent tokens are alpha-blended over --bg before checking.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "src/app/tokens.css"), "utf8");

const COMBOS = [
  ["Aurora Dark", /(?::root,\s*\[data-theme="aurora"\])\s*\{([\s\S]*?)\n\}/],
  ["Aurora Light", /\[data-theme="aurora"\]\[data-mode="light"\]\s*\{([\s\S]*?)\n\}/],
  ["Ember Dark", /\[data-theme="ember"\]\s*\{([\s\S]*?)\n\}/],
  ["Ember Light", /\[data-theme="ember"\]\[data-mode="light"\]\s*\{([\s\S]*?)\n\}/],
  ["Mist Light", /\[data-theme="mist"\]\s*\{([\s\S]*?)\n\}/],
  ["Mist Dark", /\[data-theme="mist"\]\[data-mode="dark"\]\s*\{([\s\S]*?)\n\}/],
  ["Nebula Dark", /\[data-theme="nebula"\]\s*\{([\s\S]*?)\n\}/],
  ["Nebula Light", /\[data-theme="nebula"\]\[data-mode="light"\]\s*\{([\s\S]*?)\n\}/],
  ["Sakura Dark", /\[data-theme="sakura"\]\s*\{([\s\S]*?)\n\}/],
  ["Sakura Light", /\[data-theme="sakura"\]\[data-mode="light"\]\s*\{([\s\S]*?)\n\}/],
  ["Coast Dark", /\[data-theme="coast"\]\s*\{([\s\S]*?)\n\}/],
  ["Coast Light", /\[data-theme="coast"\]\[data-mode="light"\]\s*\{([\s\S]*?)\n\}/],
  ["Cosmos Dark", /\[data-theme="cosmos"\]\s*\{([\s\S]*?)\n\}/],
  ["Cosmos Light", /\[data-theme="cosmos"\]\[data-mode="light"\]\s*\{([\s\S]*?)\n\}/],
];

// Triplets, optionally with "/ alpha" for glass surfaces.
const TRIPLET = /--([a-z0-9-]+):\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%(?:\s*\/\s*(\d*\.?\d+))?\s*;/g;

function parseBlock(source, base = {}) {
  const vars = { ...base };
  for (const m of source.matchAll(TRIPLET)) {
    vars[m[1]] = { hsl: [Number(m[2]), Number(m[3]), Number(m[4])], alpha: m[5] !== undefined ? Number(m[5]) : 1 };
  }
  return vars;
}
const baseSource = css.match(/:root\s*\{([\s\S]*?)\n\}/);
if (!baseSource) { console.error("tokens.css: could not find the base :root block"); process.exit(1); }
const base = parseBlock(baseSource[1]);

function hslToRgb([h, s, l]) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (token, vars) => {
  let [hsl, alpha] = [token.hsl, token.alpha ?? 1];
  // Glass surfaces blend over the page background of the same combination.
  if (alpha < 1 && vars["bg"]) hsl = hsl.map((channel, i) => channel * alpha + vars["bg"].hsl[i] * (1 - alpha));
  const [r, g, b] = hslToRgb(hsl).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b, vars) => { const [x, y] = [luminance(a, vars), luminance(b, vars)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [foreground, background, minimum ratio, description]
const pairs = [
  ["text", "bg", 4.5, "body text on page"], ["text", "surface", 4.5, "body text on card"],
  ["text", "surface-muted", 4.5, "body text on muted surface"],
  ["text-muted", "bg", 4.5, "secondary text on page"], ["text-muted", "surface", 4.5, "secondary text on card"],
  ["text-muted", "surface-muted", 4.5, "secondary text on muted surface"],
  ["text-faint", "surface", 4.5, "faint labels on card"],
  ["on-primary", "primary", 4.5, "button label"], ["primary", "surface", 4.5, "link text on card"],
  ["primary", "bg", 4.5, "link text on page"],
  ["secondary", "surface", 4.5, "secondary-family text"],
  ["success", "surface", 4.5, "success text"], ["warning", "surface", 4.5, "warning text"],
  ["danger", "surface", 4.5, "error text"], ["danger", "bg", 4.5, "error text on page"],
  ["focus-ring", "bg", 3, "focus ring"], ["focus-ring", "surface", 3, "focus ring on card"],
  ["border", "surface", 1.2, "decorative border (informational only)"],
  ...Array.from({ length: 6 }, (_, i) => [`chart-${i + 1}`, "surface", 3, `chart series ${i + 1} on card`]),
  ...Array.from({ length: 6 }, (_, i) => [`chart-${i + 1}`, "bg", 3, `chart series ${i + 1} on page`]),
  ...Array.from({ length: 10 }, (_, i) => [`field-${i + 1}`, "surface", 3, `field color ${i + 1} on card`]),
  ...Array.from({ length: 10 }, (_, i) => [`field-${i + 1}`, "bg", 3, `field color ${i + 1} on page`]),
];

let failures = 0;
let checked = 0;
for (const [label, blockRe] of COMBOS) {
  const match = css.match(blockRe);
  if (!match) { console.error(`tokens.css: could not find block for ${label}`); failures++; continue; }
  const vars = parseBlock(match[1], base);
  for (const [fg, bg, min, desc] of pairs) {
    if (!vars[fg] || !vars[bg]) { console.error(`${label}: missing token ${fg} or ${bg}`); failures++; continue; }
    checked++;
    const r = ratio(vars[fg], vars[bg], vars);
    if (r < min) { console.error(`FAIL ${label}: ${desc} (${fg} on ${bg}) ${r.toFixed(2)} < ${min}`); failures++; }
  }
}

// The default field palette in src/lib/fields/palette.ts must match the theme-independent --field-N tokens exactly.
const toHex = (token) => "#" + hslToRgb(token.hsl).map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
const paletteSource = readFileSync(join(root, "src/lib/fields/palette.ts"), "utf8");
const paletteHex = [...paletteSource.matchAll(/"(#[0-9a-f]{6})"/g)].map((m) => m[1]);
if (paletteHex.length !== 10) { console.error(`palette.ts: expected 10 colors, found ${paletteHex.length}`); failures++; }
for (let i = 1; i <= 10; i++) {
  const wanted = base[`field-${i}`] ? toHex(base[`field-${i}`]) : null;
  if (paletteHex[i - 1] !== wanted) { console.error(`palette.ts color ${i} is ${paletteHex[i - 1]} but --field-${i} gives ${wanted}`); failures++; }
}

console.log(`contrast pairs checked: ${checked} across ${COMBOS.length} theme/mode combinations, palette colors matched: ${paletteHex.length}`);
if (failures) { console.error(`tokens:check FAILED (${failures})`); process.exit(1); }
console.log("tokens:check OK");
