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
- R-05 confirmed by the auth spike: reset tokens stored in plaintext; wrap-or-replace decision scheduled
  for Phase 10 (mitigation holds: 30-minute single-use tokens).
- Browser layout checks at 375/768/1440 px and component-level tests still pending (Phase 8).
- Safe checkpoint pending owner approval: recovery-gate code/doc changes plus package-lock.json,
  next-env.d.ts and the MASTER_PROMPT.md decision.
