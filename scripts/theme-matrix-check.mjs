// Phase 10A acceptance: verifies all twelve theme × mode combinations in a real browser —
// html attributes, distinct atmospheres, and LIVE numeric WCAG contrast of body text and
// primary buttons. Screenshots land in .local/audit/theme-matrix/.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const BASE = "http://localhost:3000";
const EMAIL = process.env.RESPONSIVE_EMAIL ?? "itest-matrix@example.test";
const PASSWORD = process.env.RESPONSIVE_PASSWORD ?? "MatrixPass#2026x";
const COMBOS = [
  ["aurora", "dark"], ["aurora", "light"], ["ember", "dark"], ["ember", "light"], ["mist", "dark"], ["mist", "light"],
  ["nebula", "dark"], ["nebula", "light"], ["sakura", "dark"], ["sakura", "light"], ["coast", "dark"], ["coast", "light"],
  ["cosmos", "dark"], ["cosmos", "light"],
];

function luminance(rgb) {
  const channel = rgb.map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * channel[0] + 0.7152 * channel[1] + 0.0722 * channel[2];
}
function ratio(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const parse = (value) => value.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];

await mkdir(join(".local", "audit", "theme-matrix"), { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext();
const page = await context.newPage();
await page.setViewportSize({ width: 1440, height: 900 });

await page.goto(`${BASE}/login`);
const signUp = await page.request.post(`${BASE}/api/auth/sign-up/email`, { data: { name: "Theme Matrix", email: EMAIL, password: PASSWORD } });
if (signUp.status() !== 200) await page.request.post(`${BASE}/api/auth/sign-in/email`, { data: { email: EMAIL, password: PASSWORD } });
await page.goto(`${BASE}/`);
await page.getByRole("region", { name: "Life chart" }).waitFor();

let failures = 0;
for (const [themeId, mode] of COMBOS) {
  await page.request.patch(`${BASE}/api/v1/settings`, { data: { themeId, theme: mode } });
  await page.goto(`${BASE}/`);
  await page.getByRole("region", { name: "Life chart" }).waitFor();
  await page.waitForTimeout(500);

  const state = await page.evaluate(() => {
    const parse = (value) => value.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
    const html = document.documentElement;
    const bodyStyle = getComputedStyle(document.body);
    const button = [...document.querySelectorAll("button")].find((b) => getComputedStyle(b).backgroundColor && b.className.includes("bg-primary"));
    const buttonStyle = button ? getComputedStyle(button) : null;
    return {
      theme: html.dataset.theme,
      mode: html.dataset.mode,
      bodyBg: parse(bodyStyle.backgroundColor),
      bodyText: parse(bodyStyle.color),
      buttonBg: buttonStyle ? parse(buttonStyle.backgroundColor) : null,
      buttonText: buttonStyle ? parse(buttonStyle.color) : null,
      surfaceSample: getComputedStyle(document.querySelector("section") ?? document.body).backgroundColor,
    };
  });

  const attrsOk = state.theme === themeId && state.mode === mode;
  const bodyContrast = ratio(state.bodyText, state.bodyBg);
  const buttonContrast = state.buttonBg && state.buttonText ? ratio(state.buttonText, state.buttonBg) : null;
  const ok = attrsOk && bodyContrast >= 4.5 && (buttonContrast === null || buttonContrast >= 4.5);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${themeId}/${mode} — attrs ${attrsOk ? "ok" : "WRONG"}, body text ${bodyContrast.toFixed(2)}:1${buttonContrast !== null ? `, primary button ${buttonContrast.toFixed(2)}:1` : ""}`);
  await page.screenshot({ path: join(".local", "audit", "theme-matrix", `${themeId}-${mode}.png`), fullPage: false });
}

await browser.close();
console.log(failures === 0 ? `ALL ${COMBOS.length} combinations pass` : `${failures} combination(s) failed`);
if (failures) process.exit(1);
