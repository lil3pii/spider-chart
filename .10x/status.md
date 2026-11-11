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
- Browser layout checks at 375/768/1440 px and component-level tests still pending (Phase 8).

R-05 resolved (2026-11-11, D-68): reset identifiers stored hashed through the supported
`verification.storeIdentifier` option; regression tests in `tests/integration/reset-token-hash.test.ts`.

Safe checkpoint done (2026-11-11): commits d8e1aed (recovery gate), f09bd8b (lockfile + next-env.d.ts),
7ab5c63 (MASTER_PROMPT.md). No remote, nothing pushed.
