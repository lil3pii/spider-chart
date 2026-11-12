// Phase 10 critical-flow E2E (REQ-E2E): real browser against a running server (dev or production).
// Deterministic user + clean-up friendly prefix. Run: node scripts/e2e-critical-flows.mjs
// Covers: registration, login, session persistence, protected redirect, field creation, nested
// navigation, manual logging, score display, appearance persistence, reduced motion, mobile drawer,
// usage page, logout. Prints PASS/FAIL per flow; exit 1 on any failure.
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const EMAIL = `itest-e2e-${Date.now()}@example.test`;
const PASSWORD = "E2ePass#2026x";

let failures = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ channel: "chrome", headless: true });

// ---- 1. Protected route redirects an anonymous visitor ----
{
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/usage`);
  await page.waitForURL(/\/login/, { timeout: 15000 });
  check("anonymous /usage redirects to /login", page.url().includes("/login"));
  await context.close();
}

// ---- 2. Registration + session persistence ----
// ---- 2. Registration (own context), then a fresh context for the UI login flow ----
{
  const signupContext = await browser.newContext();
  const signupPage = await signupContext.newPage();
  const res = await signupPage.request.post(`${BASE}/api/auth/sign-up/email`, { data: { name: "E2E Runner", email: EMAIL, password: PASSWORD } });
  check("sign-up succeeds", res.status() === 200, `status ${res.status()}`);
  await signupContext.close();
}

const context = await browser.newContext();
const page = await context.newPage();
{
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(`${BASE}/`, { timeout: 20000 });
  await page.getByRole("region", { name: "Life chart" }).waitFor();
  check("login lands on the workspace", true);

  await page.reload();
  await page.getByRole("region", { name: "Life chart" }).waitFor();
  check("session persists after reload", true);

  // ---- 3. Create a field through the UI form ----
  await page.getByRole("button", { name: "Add field" }).click();
  await page.getByLabel("Name").fill("E2E Gym");
  await page.getByRole("button", { name: "Save field" }).click();
  await page.getByRole("button", { name: "E2E Gym: no data" }).waitFor({ timeout: 15000 });
  check("field creation through the form", true);

  // ---- 4. Nested field + subchart navigation ----
  await page.getByRole("button", { name: "Add subfield to E2E Gym" }).click();
  await page.getByLabel("Name").fill("Push day");
  await page.getByRole("button", { name: "Save field" }).click();
  await page.getByRole("button", { name: "Show E2E Gym" }).waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "E2E Gym: no data" }).click();
  await page.getByRole("region", { name: "Scores" }).waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Open subfield chart" }).click();
  await page.waitForURL(/parent=/, { timeout: 15000 }).catch(() => {});
  await page.getByRole("button", { name: /^Push day:/ }).waitFor({ timeout: 15000 });
  check("nested navigation opens the subchart level", page.url().includes("parent="));

  // ---- 5. Manual logging produces a visible score ----
  const fields = await page.request.get(`${BASE}/api/v1/fields?page=1&limit=100`).then((r) => r.json());
  const gym = fields.data.items.find((f) => f.name === "E2E Gym");
  const profile = await page.request.get(`${BASE}/api/v1/profile`).then((r) => r.json());
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: profile.data.timezone }).format(new Date());
  const logged = await page.request.post(`${BASE}/api/v1/activities`, {
    headers: { "idempotency-key": crypto.randomUUID() },
    data: { localDate: today, description: "E2E full session", items: [{ fieldId: gym.id, completion: "complete" }] },
  });
  check("manual activity recorded", logged.status() === 201, `status ${logged.status()}`);
  await page.goto(`${BASE}/?field=${gym.id}`);
  const scoresRegion = page.getByRole("region", { name: "Scores" });
  await scoresRegion.waitFor();
  await scoresRegion.getByText("8.9").first().waitFor({ timeout: 15000 });
  check("score appears in the detail panel", true);

  // ---- 6. Appearance: identity persists after apply + reload ----
  await page.goto(`${BASE}/settings`);
  await page.getByRole("heading", { name: "Appearance", exact: true }).waitFor();
  await page.getByRole("radio", { name: "Use the ember identity" }).check();
  await page.getByRole("button", { name: "Save appearance" }).click();
  await page.getByText("Appearance saved.").waitFor({ timeout: 15000 });
  await page.reload();
  const themeAttr = await page.evaluate(() => document.documentElement.dataset.theme);
  check("theme identity persists after reload", themeAttr === "ember", `data-theme=${themeAttr}`);

  // ---- 7. Reduced motion setting reaches the document ----
  const patch = await page.request.patch(`${BASE}/api/v1/settings`, { data: { reducedMotion: "on" } });
  check("reduced-motion setting saved", patch.status() === 200);
  await page.reload();
  const motionAttr = await page.evaluate(() => document.documentElement.getAttribute("data-reduced-motion"));
  check("reduced-motion reaches the document", motionAttr === "on", `attr=${motionAttr}`);
  await page.request.patch(`${BASE}/api/v1/settings`, { data: { reducedMotion: "system" } });

  // ---- 8. Usage dashboard loads ----
  await page.goto(`${BASE}/usage`);
  await page.getByRole("heading", { name: "Usage and cost" }).waitFor();
  check("usage dashboard renders", true);

  // ---- 9. Mobile drawer ----
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${BASE}/`);
  await page.getByRole("region", { name: "Life chart" }).waitFor();
  await page.getByRole("button", { name: "Fields", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  check("mobile drawer opens and closes", (await page.getByRole("dialog").count()) === 0);
  await page.setViewportSize({ width: 1440, height: 900 });

  // ---- 10. Logout ends access ----
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Log out" }).first().click();
  await page.locator('a[href="/login"]').first().waitFor({ timeout: 20000 });
  await page.goto(`${BASE}/usage`);
  await page.waitForURL(/\/login/, { timeout: 15000 });
  check("logout revokes page access", page.url().includes("/login"));
}

await context.close();
await browser.close();
console.log(failures === 0 ? "E2E: all critical flows pass" : `E2E: ${failures} failure(s)`);
if (failures) process.exit(1);
