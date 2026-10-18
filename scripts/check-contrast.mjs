#!/usr/bin/env node
// Verifies WCAG contrast for the design tokens in src/app/tokens.css (REQ-UI-03). No dependencies.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "src/app/tokens.css"), "utf8");

function parseBlock(source) {
  const vars = {};
  for (const m of source.matchAll(/--([a-z0-9-]+):\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\s*;/g)) {
    vars[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return vars;
}
const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
const darkMatch = css.match(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([\s\S]*?)\n\s*\}/);
if (!rootMatch || !darkMatch) { console.error("tokens.css: could not find :root or dark block"); process.exit(1); }
const light = parseBlock(rootMatch[1]);
const dark = { ...light, ...parseBlock(darkMatch[1]) };

function hslToRgb([h, s, l]) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hsl) => { const [r, g, b] = hslToRgb(hsl).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [foreground, background, minimum ratio, description]
const pairs = [
  ["text", "bg", 4.5, "body text on page"], ["text", "surface", 4.5, "body text on card"],
  ["text", "surface-muted", 4.5, "body text on muted surface"],
  ["text-muted", "bg", 4.5, "secondary text on page"], ["text-muted", "surface", 4.5, "secondary text on card"],
  ["text-muted", "surface-muted", 4.5, "secondary text on muted surface"],
  ["on-primary", "primary", 4.5, "button label"], ["primary", "surface", 4.5, "link text on card"],
  ["primary", "bg", 4.5, "link text on page"],
  ["success", "surface", 4.5, "success text"], ["warning", "surface", 4.5, "warning text"],
  ["danger", "surface", 4.5, "error text"], ["danger", "bg", 4.5, "error text on page"],
  ["focus-ring", "bg", 3, "focus ring"], ["focus-ring", "surface", 3, "focus ring on card"],
  ["border", "surface", 1.2, "decorative border (informational only)"],
  ...Array.from({ length: 10 }, (_, i) => [`field-${i + 1}`, "surface", 3, `field color ${i + 1} on card`]),
  ...Array.from({ length: 10 }, (_, i) => [`field-${i + 1}`, "bg", 3, `field color ${i + 1} on page`]),
];
let failures = 0;
for (const [mode, vars] of [["light", light], ["dark", dark]]) {
  for (const [fg, bg, min, label] of pairs) {
    if (!vars[fg] || !vars[bg]) { console.error(`missing token ${fg} or ${bg}`); failures++; continue; }
    const r = ratio(vars[fg], vars[bg]);
    if (r < min) { console.error(`FAIL ${mode}: ${label} (${fg} on ${bg}) ${r.toFixed(2)} < ${min}`); failures++; }
  }
}
// The default field palette in src/lib/fields/palette.ts must match the --field-N tokens exactly.
const toHex = (hsl) => "#" + hslToRgb(hsl).map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
const paletteSource = readFileSync(join(root, "src/lib/fields/palette.ts"), "utf8");
const paletteHex = [...paletteSource.matchAll(/"(#[0-9a-f]{6})"/g)].map((m) => m[1]);
if (paletteHex.length !== 10) { console.error(`palette.ts: expected 10 colors, found ${paletteHex.length}`); failures++; }
for (let i = 1; i <= 10; i++) {
  const wanted = light[`field-${i}`] ? toHex(light[`field-${i}`]) : null;
  if (paletteHex[i - 1] !== wanted) { console.error(`palette.ts color ${i} is ${paletteHex[i - 1]} but --field-${i} gives ${wanted}`); failures++; }
}

console.log(`contrast pairs checked: ${pairs.length * 2}, palette colors matched: ${paletteHex.length}`);
if (failures) { console.error(`tokens:check FAILED (${failures})`); process.exit(1); }
console.log("tokens:check OK");
