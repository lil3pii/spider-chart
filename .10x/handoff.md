# Handoff

Checkpoint done (2026-11-11): d8e1aed (recovery gate), f09bd8b (lockfile + next-env.d.ts),
7ab5c63 (MASTER_PROMPT.md). R-05 fixed with the library's supported `verification.storeIdentifier`
option (D-68) — regression tests in `tests/integration/reset-token-hash.test.ts`, spike report now
records `resetTokenStoredInPlaintext: false`.

Phase 9 done (2026-11-11): `/usage` dashboard + `/api/v1/usage/{records,summary}` with filters and
isolation; read-time estimates from the price table (D-71); integration-tested, browser-verified.

Phase 10 progress (2026-11-11/12): OpenAI adapter (D-72, REQ-PRV-01 contract-complete); Aurora design
baseline implemented in production (D-73/D-74): six theme × mode token systems, ambient background,
radar v3, self-hosted typography, GitHub footer, theme picker, additive migration for
`UserSettings.themeId`; `scripts/theme-matrix-check.mjs` passes 6/6 combinations with live numeric
contrast; production screenshots at 375/768/1440 in `.local/audit/`.

Phase 8 done (2026-11-11): radar morph from real data (D-69, no Framer Motion), subchart crossfade,
collapsible sidebar, mobile drawer, Appearance form with server-side contrast validation, reduced
motion (system/on/off). `node scripts/responsive-check.mjs` (dev server + local Chrome, D-70) passes
13/13 checks at 375/768/1440 px.

Phase 9 done (2026-11-11): `/usage` dashboard + `/api/v1/usage/{records,summary}` with filters and
isolation; read-time estimates from the price table (D-71); integration-tested, browser-verified.

Pending owner decisions:
1. Real OpenRouter round trip: put `OPENROUTER_API_KEY` (and optionally `OPENROUTER_TEST_MODEL`, a `:free`
   model) into `.env.local` and approve one limited request; the procedure is in the recovery report.
2. Second adapter for REQ-PRV-01: recommendation is OpenAI (scheduled before Phase 10 release acceptance).

Next implementation step after those decisions: Phase 10 (security review, e2e, release) — the OpenAI
adapter for REQ-PRV-01 lands inside it, before release acceptance.
