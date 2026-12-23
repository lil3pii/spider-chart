#!/usr/bin/env node
// Phase 8 responsive + motion verification against a running dev server (node scripts/responsive-check.mjs).
// Uses the locally installed Chrome (channel "chrome"), so no browser download is needed. Screenshots land in
// .local/responsive/. Exit code 1 on the first failed assertion; every check is printed.
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const EMAIL = process.env.RESPONSIVE_EMAIL ?? "itest-browser@example.test";
const PASSWORD = process.env.RESPONSIVE_PASSWORD ?? "BrowserPass#2026x";

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext();
const page = await context.newPage();

// Sign in through the real login page.
await page.goto(`${BASE}/login`);
await page.getByLabel("Email").fill(EMAIL);
await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
await page.getByRole("button", { name: "Log in" }).click();
await page.waitForURL(`${BASE}/`);

async function visitWorkspace(width, height) {
  await page.setViewportSize({ width, height });
  await page.goto(`${BASE}/`);
  await page.getByRole("region", { name: "Life chart" }).waitFor();
}

// ---- Width checks ---------------------------------------------------------------------------
await visitWorkspace(375, 812);
{
  const switcher = page.getByRole("button", { name: "Fields", exact: true });
  check("375px: mobile panel switcher is visible", await switcher.isVisible());
  const sidebarSection = page.getByRole("region", { name: "Fields", exact: true });
  check("375px: inline field sidebar is hidden", !(await sidebarSection.isVisible()));
  const svg = page.getByRole("group", { name: /Radar chart/i });
  const box = await svg.boundingBox();
  check("375px: radar chart fits the viewport", box !== null && box.width <= 375, box ? `${Math.round(box.width)}px wide` : "");
  await switcher.click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  check("375px: field drawer opens as a dialog", await dialog.isVisible());
  await page.keyboard.press("Escape");
  await page.waitForTimeout(80);
  check("375px: drawer closes on Escape", (await page.getByRole("dialog").count()) === 0);
  await page.screenshot({ path: join(root, ".local", "responsive", "workspace-375.png"), fullPage: true });
}

await visitWorkspace(768, 1024);
{
  const switcher = page.getByRole("button", { name: "Fields", exact: true });
  check("768px: mobile switcher is hidden", (await switcher.count()) === 0 || !(await switcher.isVisible()));
  const sidebarSection = page.getByRole("region", { name: "Fields", exact: true });
  check("768px: field sidebar renders inline", await sidebarSection.isVisible());
  await page.screenshot({ path: join(root, ".local", "responsive", "workspace-768.png"), fullPage: true });
}

await visitWorkspace(1440, 900);
{
  const grid = page.locator("main > div").first();
  const columns = (await grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length));
  check("1440px: workspace uses three columns", columns === 3, `${columns} tracks`);
  const switcher = page.getByRole("button", { name: "Fields", exact: true });
  check("1440px: mobile switcher is hidden", (await switcher.count()) === 0 || !(await switcher.isVisible()));
  await page.screenshot({ path: join(root, ".local", "responsive", "workspace-1440.png"), fullPage: false });
}

// ---- Reduced motion -------------------------------------------------------------------------
const collapseBox = page.getByRole("region", { name: "Fields", exact: true }).locator("#fields-list");
const duration = () => collapseBox.evaluate((el) => getComputedStyle(el).transitionDuration);

await page.request.patch(`${BASE}/api/v1/settings`, { data: { reducedMotion: "off" } });
await page.emulateMedia({ reducedMotion: "reduce" });
await page.reload();
await page.getByRole("region", { name: "Life chart" }).waitFor();
check("reducedMotion=off opts out of the OS preference", (await duration()) === "0.2s", await duration());

await page.request.patch(`${BASE}/api/v1/settings`, { data: { reducedMotion: "system" } });
await page.emulateMedia({ reducedMotion: "reduce" });
await page.reload();
await page.getByRole("region", { name: "Life chart" }).waitFor();
check("reducedMotion=system follows the OS reduce preference", (await duration()) === "1e-05s", await duration());

await page.emulateMedia({ reducedMotion: "no-preference" });
await page.waitForTimeout(100);
check("reducedMotion=system keeps motion without the OS preference", (await duration()) === "0.2s", await duration());

await page.request.patch(`${BASE}/api/v1/settings`, { data: { reducedMotion: "off" } });

// ---- Custom colors reach the page -------------------------------------------------------------
await page.request.patch(`${BASE}/api/v1/settings`, { data: { primaryColor: "#148a63", secondaryColor: "#9c711c" } });
await page.goto(`${BASE}/settings`);
await page.getByRole("heading", { name: "Appearance", exact: true }).waitFor();
const applied = await page.evaluate(() => ({
  primary: getComputedStyle(document.documentElement).getPropertyValue("--primary").trim(),
  accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
}));
check("custom colors apply to the document", applied.primary === "160 75% 31%" && applied.accent === "40 70% 36%", JSON.stringify(applied));
await page.screenshot({ path: join(root, ".local", "responsive", "settings-1440.png"), fullPage: false });

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exit(1);
