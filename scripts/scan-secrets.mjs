#!/usr/bin/env node
// Lightweight secret scan (REQ-GEN-06). No dependencies. Not a replacement for a dedicated scanner in CI.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const patterns = [
  [/sk-or-v1-[A-Za-z0-9]{20,}/, "OpenRouter-style key"],
  [/sk-ant-[A-Za-z0-9_-]{20,}/, "Anthropic-style key"],
  [/sk-[A-Za-z0-9]{32,}/, "OpenAI-style key"],
  [/AIza[0-9A-Za-z_-]{35}/, "Google API key"],
  [/ghp_[A-Za-z0-9]{36}/, "GitHub token"],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, "private key block"],
];
const skipDirs = new Set(["node_modules", ".git", ".next", "coverage"]);
const skipFiles = new Set(["scripts/scan-secrets.mjs"]);
const gitignoreText = existsSync(join(root, ".gitignore")) ? readFileSync(join(root, ".gitignore"), "utf8") : "";
const envIgnored = /^\.env$/m.test(gitignoreText) && /^\.env\.\*$/m.test(gitignoreText);
const findings = [];

(function walk(dir) {
  for (const name of readdirSync(join(root, dir || "."))) {
    if (skipDirs.has(name)) continue;
    const rel = join(dir, name).split("\\").join("/");
    const full = join(root, rel);
    if (statSync(full).isDirectory()) { walk(rel); continue; }
    if (/^\.env(\..+)?$/.test(name) && name !== ".env.example") {
      // Local env files hold real secrets by design. They are fine as long as git ignores them, and they are not scanned.
      if (!envIgnored) findings.push(`${rel}: env file is not ignored by git`);
      continue;
    }
    if (skipFiles.has(rel) || statSync(full).size > 1_000_000) continue;
    const text = readFileSync(full, "utf8");
    for (const [re, label] of patterns) if (re.test(text)) findings.push(`${rel}: looks like a ${label}`);
  }
})("");

if (!envIgnored || !/^!\.env\.example$/m.test(gitignoreText)) findings.push(".gitignore must ignore .env and .env.* and keep .env.example");

if (findings.length) { console.error(`secrets:scan FAILED (${findings.length})`); findings.forEach((f) => console.error(` - ${f}`)); process.exit(1); }
console.log("secrets:scan OK");
