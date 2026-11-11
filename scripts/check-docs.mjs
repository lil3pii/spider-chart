#!/usr/bin/env node
// Documentation consistency checker (decision D-17). No dependencies.
// Checks: requirement table integrity, acceptance criteria, phase validity, Master Prompt section
// coverage, README headings, linked files exist, contract names referenced in docs exist,
// English-only artifacts (no Arabic-script characters).
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const fail = (msg) => errors.push(msg);
const read = (p) => readFileSync(join(root, p), "utf8");

// 1. Requirement table ---------------------------------------------------------------------------
const req = read("docs/REQUIREMENTS.md");
const rows = req.split("\n").filter((l) => /^\| REQ-/.test(l));
const validPhases = new Set([..."0123456789".split(""), "10", "all"]);
const ids = new Set();
const coveredSections = new Set();
for (const line of rows) {
  const cells = line.split("|").slice(1, -1).map((c) => c.trim());
  const [id, text, src, scope, phase, ac] = cells;
  if (cells.length !== 6) { fail(`${id}: expected 6 columns, found ${cells.length}`); continue; }
  if (ids.has(id)) fail(`${id}: duplicate id`);
  ids.add(id);
  if (!text) fail(`${id}: empty requirement text`);
  if (!ac || ac.length < 15) fail(`${id}: missing or trivial acceptance criterion`);
  if (!["MVP", "Deferred"].includes(scope)) fail(`${id}: invalid scope '${scope}'`);
  if (!validPhases.has(phase)) fail(`${id}: invalid phase '${phase}'`);
  coveredSections.add(src.split(".")[0]);
}
const required = ["0","1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","16","17","18","20","21","22","23","24"];
for (const s of required) if (!coveredSections.has(s)) fail(`Master Prompt section ${s} has no requirement`);

// 2. Phase references in PHASES.md ---------------------------------------------------------------
const phases = read("docs/PHASES.md");
for (let n = 0; n <= 10; n++) if (!new RegExp(`^## Phase ${n} `, "m").test(phases)) fail(`PHASES.md: Phase ${n} missing`);
for (const id of ids) {
  const phaseCell = rows.find((l) => l.startsWith(`| ${id} `)).split("|")[5].trim();
  if (phaseCell !== "all" && !phases.includes(id.replace(/-\d+$/, "")) && !new RegExp(`${id.replace(/-\d+$/, "")}`).test(phases)) {
    // Family prefix (e.g. REQ-KEY) must appear in PHASES.md under some phase
    fail(`${id}: family not referenced in PHASES.md`);
  }
}

// 3. README headings and links -------------------------------------------------------------------
const readme = read("README.md");
const headings = [
  "Purpose", "Problem", "Requirements and feature checklist", "MVP scope", "Technical architecture",
  "Folder and file structure", "AI provider integration", "API key storage", "AI response contract",
  "Scoring logic", "Data model", "Internal API contracts", "Activity pipeline", "Parent fields and subfields",
  "Security, privacy and memory", "Development phases", "Commands", "Environment variables",
  "Feature status", "Known bugs and decisions", "Recent changes",
];
for (const h of headings) if (!new RegExp(`^## .*${h}`, "mi").test(readme)) fail(`README missing section: ${h}`);

// 3. Links between the documents resolve ----------------------------------------------------------
// Generated and runtime directories are excluded from every walk below (same policy as scan-secrets).
const skipDir = (name) => name === "node_modules" || name === ".git" || name === ".next" || name === ".zwork" || name === ".local";

const mdFiles = [];
(function walk(dir) {
  for (const name of readdirSync(join(root, dir || "."))) {
    if (skipDir(name)) continue;
    const rel = join(dir, name).split("\\").join("/");
    if (statSync(join(root, rel)).isDirectory()) walk(rel); else mdFiles.push(rel);
  }
})("");
for (const f of mdFiles.filter((p) => p.endsWith(".md"))) {
  const text = read(f);
  for (const m of text.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:)/.test(target)) continue;
    if (!existsSync(resolve(root, dirname(f), target))) fail(`${f}: dangling link ${target}`);
  }
}

// 4. Contract names referenced in API_CONTRACTS.md exist -----------------------------------------
const contractSrc = readdirSync(join(root, "src/contracts")).map((f) => read(`src/contracts/${f}`)).join("\n");
const apiDoc = read("docs/API_CONTRACTS.md");
const names = new Set([...apiDoc.matchAll(/`([a-z][A-Za-z0-9]*Schema)`/g)].map((m) => m[1]));
for (const n of names) {
  if (!new RegExp(`export (const|function) ${n}\\b`).test(contractSrc)) fail(`API_CONTRACTS.md references missing contract: ${n}`);
}

// 5. English-only scan (Arabic-script range covers Persian) ---------------------------------------
const textExt = /\.(md|ts|tsx|mjs|js|json|py|yml|yaml|css|txt|example)$/;
const arabic = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
(function scan(dir) {
  for (const name of readdirSync(join(root, dir || "."))) {
    if (skipDir(name)) continue;
    const rel = join(dir, name).split("\\").join("/");
    if (statSync(join(root, rel)).isDirectory()) { scan(rel); continue; }
    if (textExt.test(name) && arabic.test(read(rel))) fail(`${rel}: contains Arabic-script text (English-only policy)`);
  }
})("");

// Result --------------------------------------------------------------------------------------------
console.log(`requirements: ${ids.size}, contract names checked: ${names.size}, files scanned: ${mdFiles.length}`);
if (errors.length) {
  console.error(`docs:check FAILED (${errors.length})`);
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}
console.log("docs:check OK");
