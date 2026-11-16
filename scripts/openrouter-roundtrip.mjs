// Live roundtrip against the REAL provider — runs only when the owner explicitly starts it and the
// server is connected to the DEDICATED integration-test database (D-79/D-80). Requirements enforced:
//  - the key is read ONLY from the environment and never printed, logged or stored in the repo;
//  - the server is PROVEN to write to the dedicated database (read-only marker check) before any
//    provider interaction — otherwise the script fails closed (D-80);
//  - the chosen model must be PROVEN free by the provider's own pricing data — otherwise the script
//    stops before any chat request;
//  - provider calls: GET /key (validate), GET /models (public, twice), one chat, at most one repair;
//  - cleanup is best-effort on EVERY exit path (success, failure, timeout, Ctrl+C) — the stored
//    connection is deleted so no key material stays at rest; SIGKILL/power loss cannot be covered.
// Modes:
//   npm run dev:test                                  # server on the dedicated database (terminal 1)
//   node scripts/openrouter-roundtrip.mjs --check-only    # verifies isolation, exits before any provider call
//   OPENROUTER_TEST_MODEL=<model> node scripts/openrouter-roundtrip.mjs   # the real round trip
//   npm run test:db:cleanup                           # removes leftover itest-* users + vendor fixtures
// Exit codes: 2 = prerequisites missing (key/model), 1 = a step failed, 0 = all steps passed.
import { config } from "dotenv";
import { assertIntegrationDatabase, INTEGRATION_DB_NAME, integrationDatabaseUrl } from "./lib/integration-db.mjs";

config({ path: ".env.local", quiet: true });

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const KEY = process.env.OPENROUTER_API_KEY;
const MODEL = process.env.OPENROUTER_TEST_MODEL;
const CHECK_ONLY = process.argv.includes("--check-only");

const steps = [];
const step = (name, ok, detail = "") => {
  steps.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const summary = () => {
  const passed = steps.filter((s) => s.ok).length;
  console.log(`\n${passed}/${steps.length} steps passed`);
};

class RoundtripFailure extends Error {
  constructor(name, detail) {
    super(`${name}${detail ? `: ${detail}` : ""}`);
    this.stepName = name;
    this.detail = detail;
  }
}
const fail = (name, detail = "") => {
  throw new RoundtripFailure(name, detail);
};

let cookie = null;
let connectionId = null;
const cleanup = { connectionDeleted: false, attempted: false };

/** Best-effort removal of the stored connection on EVERY exit path (F1). Never prints credentials. */
async function bestEffortCleanup() {
  if (cleanup.attempted) return;
  cleanup.attempted = true;
  if (cleanup.connectionDeleted) {
    console.log("cleanup: the stored connection was already deleted (no key material at rest)");
    return;
  }
  if (!cookie || !connectionId) {
    console.log("cleanup: nothing to remove (no connection was created in this run)");
    return;
  }
  try {
    const removed = await api(`/providers/connections/${connectionId}`, { method: "DELETE", cookie });
    cleanup.connectionDeleted = removed.status === 204 || removed.status === 200;
    console.log(`cleanup: connection deletion ${cleanup.connectionDeleted ? "succeeded" : `failed (status ${removed.status})`}`);
  } catch {
    console.log("cleanup: connection deletion failed (network error)");
  }
  if (!cleanup.connectionDeleted) {
    console.log(`recovery: a stored connection may remain on "${INTEGRATION_DB_NAME}" — run \`npm run test:db:cleanup\` to remove leftover itest-* records`);
  }
}

process.on("SIGINT", () => {
  void bestEffortCleanup().finally(() => process.exit(130));
});
process.on("SIGTERM", () => {
  void bestEffortCleanup().finally(() => process.exit(143));
});

const json = async (res) => {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return null; }
};
async function api(path, { method = "GET", cookie: session, body, headers = {} } = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: { ...(session ? { cookie: session } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await json(res), headers: res.headers };
}

/** D-80, fail-closed: the server must be PROVEN to write the dedicated database (read-only check). */
async function verifyIsolatedDatabase(userId) {
  let dedicated = "";
  try {
    dedicated = integrationDatabaseUrl(process.env.DATABASE_URL);
    assertIntegrationDatabase(dedicated);
  } catch (error) {
    fail("dedicated database URL", error instanceof Error ? error.message : String(error));
  }
  const { Client } = await import("pg");
  const client = new Client({ connectionString: dedicated });
  await client.connect();
  try {
    const found = await client.query(`SELECT 1 FROM "User" WHERE id = $1`, [userId]);
    if (found.rowCount !== 1) {
      fail("isolated database verified", `the server did not write the test user to "${INTEGRATION_DB_NAME}" — it is NOT isolated, refusing to continue`);
    }
  } finally {
    await client.end();
  }
}

async function deleteStoredConnection() {
  const removed = await api(`/providers/connections/${connectionId}`, { method: "DELETE", cookie });
  const ok = removed.status === 204 || removed.status === 200;
  cleanup.connectionDeleted = ok;
  cleanup.attempted = true;
  return ok;
}

async function run() {
  // ---- 0. Prerequisites ----
  if (!CHECK_ONLY) {
    if (!KEY) {
      console.error("OPENROUTER_API_KEY is not set in the environment. Put it in .env.local on this machine only (never in chat or Git) and rerun.");
      process.exit(2);
    }
    if (!MODEL) {
      console.error("OPENROUTER_TEST_MODEL is not set. Choose a model with a ':free' suffix (shell env overrides .env.local) and rerun.");
      process.exit(2);
    }
  }

  const health = await fetch(`${BASE}/api/health`).then((r) => r.status).catch(() => 0);
  if (health !== 200) fail("server reachable", "start `npm run dev:test` (dedicated database) or `npm run start` first");
  step("server reachable", true);

  // Fresh deterministic account for this run (Origin header mirrors a browser request; the app checks it).
  const email = `itest-roundtrip-${Date.now()}@example.test`;
  const signUp = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST", headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ name: "Round Trip", email, password: "RoundTrip#2026x" }),
  });
  if (signUp.status !== 200) fail("sign-up", `status ${signUp.status}`);
  const signUpBody = await json(signUp);
  const userId = signUpBody?.user?.id ?? "";
  cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  step("sign-up", true);

  // ---- 0b. Fail-closed isolation check (D-80): before ANY provider interaction ----
  await verifyIsolatedDatabase(userId);
  step("isolated database verified", true, `the server writes to "${INTEGRATION_DB_NAME}"`);
  if (CHECK_ONLY) {
    step("check-only mode", true, "no provider call was made; remove the probe user with `npm run test:db:cleanup`");
    return;
  }

  // ---- 1. Connection with the real key (encrypted at rest by the app) ----
  const created = await api("/providers/connections", { method: "POST", cookie, body: { provider: "openrouter", label: "Round trip", apiKey: KEY } });
  if (created.status !== 201) fail("create connection", `status ${created.status} ${created.body?.error?.type ?? ""}`);
  connectionId = created.body?.data?.id;
  step("create connection", true);

  // ---- 2. Prove the model is free from provider data BEFORE any chat request ----
  const tested = await api(`/providers/connections/${connectionId}/test`, { method: "POST", cookie });
  if (tested.status !== 200) fail("validate key", "the provider rejected the key (step 1 of the live tests)");
  step("validate key (live)", true);

  // Provider-published pricing (public endpoint, no key sent): prompt, completion AND request must be zero.
  const publicModels = await fetch("https://openrouter.ai/api/v1/models").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const publicModel = (publicModels?.data ?? []).find((m) => m.id === MODEL);
  if (!publicModel) fail("model exists in provider data", `${MODEL} is not listed by openrouter.ai`);
  const pricing = publicModel.pricing ?? {};
  const zero = (value) => value !== undefined && value !== null && Number.isFinite(Number(value)) && Number(value) === 0;
  // OpenRouter omits fee fields that do not apply: an absent `request` entry means no per-request fee.
  const noRequestFee = pricing.request === undefined || pricing.request === null || Number(pricing.request) === 0;
  if (!(zero(pricing.prompt) && zero(pricing.completion) && noRequestFee)) {
    fail("model costs nothing (prompt/completion/request)", `prompt=${String(pricing.prompt)} completion=${String(pricing.completion)} request=${String(pricing.request)} — refusing to send a request`);
  }
  step("model costs nothing (prompt/completion/request)", true, `prompt=0 completion=0 request=${pricing.request === undefined ? "absent (no per-request fee)" : "0"} (${MODEL})`);

  // freeOnly=true (F2): our own API filters the response to free models, so the chosen model cannot
  // be lost to pagination. The refresh still caches the full provider catalog server-side.
  const models = await api(`/providers/models?connectionId=${connectionId}&limit=100&refresh=true&freeOnly=true`, { cookie });
  if (models.status !== 200) fail("app model catalog", `status ${models.status}`);
  const items = models.body?.data?.items ?? [];
  const chosen = items.find((m) => m.modelId === MODEL);
  if (!chosen) fail("model exists in the catalog", `${MODEL} is not listed by the provider`);
  if (chosen.isFree !== true) fail("app catalog agrees the model is free", `isFree=${String(chosen.isFree)} — refusing to send a request`);
  step("app catalog agrees the model is free", true);

  const setDefault = await api("/providers/default", { method: "PUT", cookie, body: { connectionId, modelId: MODEL, contextBreadth: "current_conversation", acknowledgedSwitchNotice: true } });
  if (setDefault.status !== 200) fail("set default model", `status ${setDefault.status}`);
  step("set default model", true);

  // ---- 3. Field + Persian message through the real chat pipeline ----
  const field = await api("/fields", { method: "POST", cookie, body: { name: "Programming" } });
  if (field.status !== 201) fail("create field", `status ${field.status}`);
  const fieldId = field.body?.data?.id;
  step("create field", true);

  const profile = await api("/profile", { cookie });
  const timezone = profile.body?.data?.timezone ?? "UTC";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());

  const clientMessageId = crypto.randomUUID();
  // Sample message kept as ASCII escapes so the repository's English-only source policy still holds
  // (docs:check rejects literal Arabic-script text in source files); it renders as Persian at runtime.
  const PERSIAN_MESSAGE =
    "\u0627\u0645\u0631\u0648\u0632 \u06f4\u06f5 \u062f\u0642\u06cc\u0642\u0647 \u0631\u0648\u06cc \u067e\u0631\u0648\u0698\u0647\u200c\u06cc Spider Chart \u06a9\u0627\u0631 \u06a9\u0631\u062f\u0645 \u0648 \u062a\u0633\u062a\u200c\u0647\u0627 \u0631\u0627 \u0633\u0628\u0632 \u06a9\u0631\u062f\u0645.";
  const message = await api("/chat/messages", { method: "POST", cookie, body: { clientMessageId, conversationId: null, content: PERSIAN_MESSAGE } });
  if (message.status !== 201) fail("Persian message analyzed", `status ${message.status} ${message.body?.error?.type ?? ""}`);
  const turn = message.body?.data?.turn;
  if (!turn || !Array.isArray(turn.proposals) || turn.proposals.length === 0) fail("structured proposal extracted", "no proposals in the turn");
  if (turn.validationStatus === "invalid") fail("AI output validates against the contract", "validationStatus=invalid");
  step("Persian message analyzed", true, `validation=${turn.validationStatus}`);
  step("structured proposal extracted", true, `${turn.proposals.length} proposal(s)`);
  if (turn.validationStatus === "repaired") step("structured output needed one bounded repair (product policy: at most one, logged)", true);
  else step("structured output valid on the first attempt", true);

  const proposal = turn.proposals.find((p) => p.fieldId === fieldId) ?? turn.proposals[0];
  step("proposal targets a real field", Boolean(proposal?.fieldId), proposal?.fieldName ?? "");

  // ---- 4. Acceptance -> ActivityEvent + ScoreEntry ----
  const confirmKey = crypto.randomUUID();
  const confirmed = await api(`/ai-turns/${turn.id}/confirm`, { method: "POST", cookie, body: { acceptedProposalIds: [proposal.proposalId], rejectedProposalIds: [] }, headers: { "idempotency-key": confirmKey } });
  if (confirmed.status !== 200) fail("confirm proposal", `status ${confirmed.status}`);
  const entries = confirmed.body?.data?.entries ?? [];
  if (entries.length === 0) fail("ActivityEvent + ScoreEntry created", `skipped: ${JSON.stringify(confirmed.body?.data?.skipped ?? [])}`);
  step("activity + score created", true, `${entries.length} entry`);

  // ---- 5. Chart data reflects the score ----
  const radar = await api(`/chart/radar?date=${today}`, { cookie });
  const axis = (radar.body?.data?.axes ?? []).find((a) => a.fieldId === fieldId);
  if (!axis || axis.rollupScore === null) fail("chart data updated", "the field has no score on the radar");
  step("chart data updated", true, `score ${axis.rollupScore.toFixed(2)}`);

  const fieldEntries = await api(`/fields/${fieldId}/entries?page=1&limit=20`, { cookie });
  const totalEntries = fieldEntries.body?.data?.total ?? 0;

  // ---- 6. Retry with the same clientMessageId must not duplicate anything ----
  const replay = await api("/chat/messages", { method: "POST", cookie, body: { clientMessageId, conversationId: null, content: PERSIAN_MESSAGE } });
  if (replay.status !== 200 || replay.body?.data?.replayed !== true) fail("retry replays without re-analysis", `status ${replay.status}`);
  step("retry replays without re-analysis", true);

  const entriesAfter = await api(`/fields/${fieldId}/entries?page=1&limit=20`, { cookie });
  if ((entriesAfter.body?.data?.total ?? 0) !== totalEntries) fail("no duplicate activity or score", "entry count changed after retry");
  step("no duplicate activity or score", true);

  // Same confirmation replayed with the SAME key as the successful confirm returns the stored response
  // with the idempotent-replayed header (errors are intentionally not cached by the middleware).
  const first = await api(`/ai-turns/${turn.id}/confirm`, { method: "POST", cookie, body: { acceptedProposalIds: [proposal.proposalId], rejectedProposalIds: [] }, headers: { "idempotency-key": confirmKey } });
  const second = await api(`/ai-turns/${turn.id}/confirm`, { method: "POST", cookie, body: { acceptedProposalIds: [proposal.proposalId], rejectedProposalIds: [] }, headers: { "idempotency-key": confirmKey } });
  if (second.headers.get("idempotent-replayed") !== "true") fail("confirmation replay stored", `missing idempotent-replayed header (first replay status ${first.status})`);
  step("confirmation replay stored", true, `first replay status ${first.status}`);

  // ---- 7. Cleanup: remove the connection so the real key is not kept at rest after the check ----
  const removed = await deleteStoredConnection();
  step("connection deleted after the check", removed, removed ? "" : "deletion failed — see the recovery note in the cleanup output");
}

let exitCode = 0;
try {
  await run();
} catch (error) {
  if (error instanceof RoundtripFailure) step(error.stepName, false, error.detail);
  else step("unexpected error", false, error instanceof Error ? error.message : String(error));
  exitCode = 1;
}
await bestEffortCleanup();
summary();
console.log("note: the synthetic user itest-roundtrip-* stays on the dedicated database by design; `npm run test:db:cleanup` removes it (integration suites clean it too)");
process.exit(exitCode);
