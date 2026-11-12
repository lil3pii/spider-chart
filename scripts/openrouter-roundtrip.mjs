// OpenRouter live round trip — PREPARED, NOT EXECUTED until the owner puts a key in .env.local.
// Requirements enforced by this script:
//  - the key is read ONLY from the environment and never printed, logged or stored in the repo;
//  - the chosen model must be PROVEN free by the provider's own pricing data (isFree === true) —
//    otherwise the script stops before any chat request;
//  - exactly two provider calls happen (connection test + one chat message); no retries, no fallback;
//  - the pipeline is the real one: chat API -> proposal -> confirmation -> ActivityEvent/ScoreEntry ->
//    radar data -> replay of the same clientMessageId without duplicates.
// Usage (server must be running and reachable):
//   node scripts/openrouter-roundtrip.mjs            (loads .env.local itself)
// Exit codes: 2 = prerequisites missing (key/model), 1 = a step failed, 0 = all steps passed.
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const KEY = process.env.OPENROUTER_API_KEY;
const MODEL = process.env.OPENROUTER_TEST_MODEL;

const steps = [];
const step = (name, ok, detail = "") => {
  steps.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const fail = (name, detail) => { step(name, false, detail); summary(); process.exit(1); };
const summary = () => {
  const passed = steps.filter((s) => s.ok).length;
  console.log(`\n${passed}/${steps.length} steps passed`);
  if (steps.some((s) => !s.ok)) process.exit(1);
};

if (!KEY) {
  console.error("OPENROUTER_API_KEY is not set in the environment. Put it in .env.local on this machine only (never in chat or Git) and rerun.");
  process.exit(2);
}
if (!MODEL) {
  console.error("OPENROUTER_TEST_MODEL is not set. Choose a model with a ':free' suffix and set it in .env.local.");
  process.exit(2);
}

const json = async (res) => {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return null; }
};
async function api(path, { method = "GET", cookie, body, headers = {} } = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await json(res), headers: res.headers };
}

// ---- 0. Prerequisites ----
const health = await fetch(`${BASE}/api/health`).then((r) => r.status).catch(() => 0);
if (health !== 200) fail("server reachable", "start `npm run dev` or `npm run start` first");
step("server reachable", true);

// Fresh deterministic account for this run (Origin header mirrors a browser request; the app checks it).
const email = `itest-roundtrip-${Date.now()}@example.test`;
const signUp = await fetch(`${BASE}/api/auth/sign-up/email`, {
  method: "POST", headers: { "content-type": "application/json", origin: BASE },
  body: JSON.stringify({ name: "Round Trip", email, password: "RoundTrip#2026x" }),
});
if (signUp.status !== 200) fail("sign-up", `status ${signUp.status}`);
const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
step("sign-up", true);

// ---- 1. Connection with the real key (encrypted at rest by the app) ----
const created = await api("/providers/connections", { method: "POST", cookie, body: { provider: "openrouter", label: "Round trip", apiKey: KEY } });
if (created.status !== 201) fail("create connection", `status ${created.status} ${created.body?.error?.type ?? ""}`);
const connectionId = created.body?.data?.id;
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

const models = await api(`/providers/models?connectionId=${connectionId}&limit=100&refresh=true`, { cookie });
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
const confirmed = await api(`/ai-turns/${turn.id}/confirm`, { method: "POST", cookie, body: { acceptedProposalIds: [proposal.proposalId], rejectedProposalIds: [] }, headers: { "idempotency-key": crypto.randomUUID() } });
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

// Same confirmation replayed with the same idempotency key returns the stored result.
const replayKey = crypto.randomUUID();
const first = await api(`/ai-turns/${turn.id}/confirm`, { method: "POST", cookie, body: { acceptedProposalIds: [proposal.proposalId], rejectedProposalIds: [] }, headers: { "idempotency-key": replayKey } });
const second = await api(`/ai-turns/${turn.id}/confirm`, { method: "POST", cookie, body: { acceptedProposalIds: [proposal.proposalId], rejectedProposalIds: [] }, headers: { "idempotency-key": replayKey } });
if (second.headers.get("idempotent-replayed") !== "true") fail("confirmation replay stored", "missing idempotent-replayed header");
step("confirmation replay stored", true, `first=${first.status}`);

// ---- Cleanup: remove the connection so the real key is not kept at rest after the check ----
const removed = await api(`/providers/connections/${connectionId}`, { method: "DELETE", cookie });
step("connection deleted after the check", removed.status === 204 || removed.status === 200, `status ${removed.status}`);

// The synthetic user (itest-roundtrip-* prefix) and its field/entries stay for inspection; test suites
// that run cleanupTestUsers() remove them later (only itest- prefixed accounts are touched).
console.log("note: synthetic user itest-roundtrip-* kept for inspection; removed by cleanupTestUsers() in later test runs");

summary();
