#!/usr/bin/env node
// Scans the built client bundle (.next/static) for secrets and server-only identifiers (REQ-KEY-04). Run after `next build`.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const staticDir = join(root, ".next", "static");
if (!existsSync(staticDir)) {
  console.error("bundle:scan FAILED: .next/static not found. Run `npm run build` first.");
  process.exit(1);
}

const secretPatterns = [
  [/sk-or-v1-[A-Za-z0-9]{20,}/, "OpenRouter-style key"], [/sk-ant-[A-Za-z0-9_-]{20,}/, "Anthropic-style key"],
  [/sk-[A-Za-z0-9]{32,}/, "OpenAI-style key"], [/AIza[0-9A-Za-z_-]{35}/, "Google API key"],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, "private key block"],
];
// Server-only names that must never be reachable from client code.
const forbidden = ["APP_ENCRYPTION_KEY", "BETTER_AUTH_SECRET", "encryptedKey", "decryptSecret", "getDecryptedKey", "DATABASE_URL"];

// Regression guard: actual configured secret values from the local env files must never appear
// in any client asset, including source maps (REQ-KEY-04). Values are compared silently and
// never printed. Identifiers are covered by `forbidden`; this covers the values themselves.
const secretValues = new Set();
for (const name of [".env.local", ".env"]) {
  const file = join(root, name);
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (value.length >= 12) secretValues.add(value);
  }
}
const envValues = [...secretValues];

const findings = [];
let scanned = 0;
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { walk(full); continue; }
    if (!/\.(js|css|map|json|txt|html)$/.test(name)) continue;
    scanned++;
    const text = readFileSync(full, "utf8");
    const rel = full.slice(root.length + 1).split("\\").join("/");
    for (const [re, label] of secretPatterns) if (re.test(text)) findings.push(`${rel}: looks like a ${label}`);
    for (const word of forbidden) if (text.includes(word)) findings.push(`${rel}: contains server-only identifier ${word}`);
    for (const value of envValues) if (text.includes(value)) findings.push(`${rel}: contains a configured secret value from the local env files`);
  }
})(staticDir);

console.log(`bundle files scanned: ${scanned}`);
if (findings.length) { console.error(`bundle:scan FAILED (${findings.length})`); findings.forEach((f) => console.error(` - ${f}`)); process.exit(1); }
console.log("bundle:scan OK");
