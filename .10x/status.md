# Project status

Recovery gate complete (2026-11-11): all `npm run verify` gates pass — docs, tokens, secrets, lint,
typecheck, build (Next 16.4.6, Turbopack) and bundle:scan. Full test suite executed on the owner machine
against the disposable database `spider_chart_itest` (no `db:reset`): 309 passed / 3 skipped (the opt-in
live OpenRouter tests without a key). The bundle:scan failure was root-caused to better-auth's own client
import of `@better-auth/core/env` and fixed at the dependency boundary (client-only stub + browser
condition alias, D-67); the scanner was not weakened and gained a secret-value regression guard.
`tests/integration/ai-fixtures.ts` is now typed against `sendMessageResponseSchema` instead of a cast.

Open items:
- One real OpenRouter round trip (needs the owner's key plus approval; procedure prepared). REQ-PRV-01
  stays partial: the second official adapter is missing (recommendation: OpenAI).

Phase 8 (2026-11-11): implemented and browser-verified — radar morph from real data, subchart
transition, collapsible sidebar, mobile drawer, appearance customization with server-side contrast
validation, reduced motion. `scripts/responsive-check.mjs` passes 13/13 checks at 375/768/1440 px.
Playwright added as a dev dependency (D-70).

Phase 9 (2026-11-11): implemented — usage records and summary APIs with filters and isolation,
dashboard page `/usage`, read-time cost estimates from the versioned price table (D-71), actual vs
estimated always labeled. Integration-tested; page browser-verified.

Phase 10 progress (2026-11-11/12): OpenAI adapter (D-72, REQ-PRV-01 contract-complete); Aurora design
baseline implemented in production (D-73/D-74): six theme × mode token systems, ambient background,
radar v3, self-hosted typography, GitHub footer, theme picker; `tokens:check` 300 pairs across six
combinations; `theme-matrix-check.mjs` 6/6 in a real browser; production screenshots at 375/768/1440.

Still open for release readiness: real OpenRouter round trip (owner key + approval), production email
transport (R-03), shared rate-limit store before multi-instance (L-07), owner's final per-page/responsive
visual acceptance of the running app. Focused security review written (SECURITY.md §10); third-party
pen-test out of scope.

Phase 10 (2026-11-12): E2E critical flows 14/14 against the production build (`scripts/e2e-critical-flows.mjs`);
two production bugs fixed (settings save with default colors; P2002 lazy-row creation race) plus restored
`data-font`/`data-reduced-motion` layout attributes; docs/DEPLOYMENT.md added; owner approved the Aurora
Design Baseline v3 direction and all three identities from production screenshots; final visual acceptance
per page/responsive still pending the owner's review.

R-05 resolved (2026-11-11, D-68): reset identifiers stored hashed through the supported
`verification.storeIdentifier` option; regression tests in `tests/integration/reset-token-hash.test.ts`.

Safe checkpoint done (2026-11-11): commits d8e1aed (recovery gate), f09bd8b (lockfile + next-env.d.ts),
7ab5c63 (MASTER_PROMPT.md). No remote, nothing pushed.
Phase 10 release-readiness (2026-11-12): production SMTP email implemented and tested over a real
SMTP handshake (D-75); CSP enforced on every route with E2E green (D-76); backup/restore rehearsal
executed on disposable databases with identical counts/constraints/migrations; regression run proves
non-test user data survives a full verify; SECURITY §11 classifies Critical/Release blockers/Accepted
limitations. Owner visual acceptance for Phase 10A recorded (Design Baseline v3 fixed). Only remaining
release blocker: the real OpenRouter round trip (owner key in .env.local).

Phase 10 (2026-11-12): provider-change data-preservation test added (owner-approved) and green — field/activity/score/conversation/memory survive key replacement + default switch. OpenRouter round-trip script prepared (scripts/openrouter-roundtrip.mjs); guard exits 2 until OPENROUTER_API_KEY + OPENROUTER_TEST_MODEL exist in .env.local; free-model proof enforced before any chat request. Only remaining release blocker: the real live round trip.
