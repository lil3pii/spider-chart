#!/usr/bin/env node
// Phase 10A Step 1: capture the current UI for the visual audit (screenshots into .local/audit/).
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const BASE = "http://localhost:3000";
const EMAIL = process.env.RESPONSIVE_EMAIL ?? "itest-audit@example.test";
const PASSWORD = process.env.RESPONSIVE_PASSWORD ?? "AuditPass#2026x";
const out = (name) => join(".local", "audit", `${name}.png`);
import { join } from "node:path";

await mkdir(join(".local", "audit"), { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext();
const page = await context.newPage();

// Public pages first (no session).
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${BASE}/login`);
await page.getByLabel("Email").waitFor();
await page.screenshot({ path: out("login-1440"), fullPage: true });

// Register the audit user (idempotent: sign in if it already exists).
const signedIn = await (async () => {
  const res = await page.request.post(`${BASE}/api/auth/sign-up/email`, { data: { name: "Visual Audit", email: EMAIL, password: PASSWORD } });
  return res.status() === 200;
})();
if (!signedIn) {
  await page.request.post(`${BASE}/api/auth/sign-in/email`, { data: { email: EMAIL, password: PASSWORD } });
}

// Seed a small deterministic dataset through the app API when the workspace is empty.
await page.goto(`${BASE}/`);
await page.getByRole("region", { name: "Life chart" }).waitFor();
const fieldCount = await page.request.get(`${BASE}/api/v1/fields?page=1&limit=100`).then((r) => r.json()).then((d) => d.data.items.length);
if (fieldCount === 0) {
  const created = [];
  for (const name of ["Gym", "Sleep", "Programming", "Reading"]) {
    const res = await page.request.post(`${BASE}/api/v1/fields`, { data: { name } });
    created.push((await res.json()).data.id);
  }
  const today = new Date().toLocaleDateString("en-CA");
  for (const [index, fieldId] of created.slice(0, 3).entries()) {
    await page.request.post(`${BASE}/api/v1/activities`, {
      headers: { "idempotency-key": crypto.randomUUID() },
      data: { localDate: today, description: `Audit session ${index + 1}`, items: [{ fieldId, completion: index === 2 ? "partial" : "complete", partialRatio: index === 2 ? 0.5 : null }] },
    });
  }
  // Subfield under Gym for the nested chart.
  await page.request.post(`${BASE}/api/v1/fields`, { data: { name: "Push day", parentId: created[0] } });
}

await page.reload();
await page.getByRole("region", { name: "Life chart" }).waitFor();
await page.waitForTimeout(600);
await page.screenshot({ path: out("workspace-1440"), fullPage: false });

// Detail panel with a selected field.
const gymAxis = page.getByRole("button", { name: /Gym:/ }).first();
await gymAxis.click();
await page.getByRole("region", { name: "Scores" }).waitFor();
await page.waitForTimeout(500);
await page.screenshot({ path: out("detail-1440"), fullPage: false });

// Settings + usage.
await page.goto(`${BASE}/settings`);
await page.getByRole("heading", { name: "Appearance" }).waitFor();
await page.screenshot({ path: out("settings-1440"), fullPage: false });
await page.goto(`${BASE}/usage`);
await page.getByRole("heading", { name: "Usage and cost" }).waitFor();
await page.screenshot({ path: out("usage-1440"), fullPage: false });

// Mobile workspace.
await page.setViewportSize({ width: 375, height: 812 });
await page.goto(`${BASE}/`);
await page.getByRole("region", { name: "Life chart" }).waitFor();
await page.waitForTimeout(400);
await page.screenshot({ path: out("workspace-375"), fullPage: true });
await page.getByRole("button", { name: "Fields", exact: true }).click();
await page.getByRole("dialog").waitFor();
await page.screenshot({ path: out("drawer-375"), fullPage: false });

// Chat panel presence on desktop (already captured in workspace shot; capture focus state).
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${BASE}/`);
await page.getByRole("region", { name: "Life chart" }).waitFor();
await page.screenshot({ path: out("workspace-chat-1440"), fullPage: true });

await browser.close();
console.log("audit screenshots written to .local/audit/");
