# Handoff

## Current handoff
From: SDE/DBA/security (Phase 2 authoring) to the owner (verification), then Phase 3.
Owner runs: `npm install`, `npm run db:up`, `npm run db:migrate:init`, `npm run db:constraints`, `npm run db:migrate`, `npm run verify`.
Send back: full `verify` output and `.local/spike-auth-report.json`.
Likely first failures to expect: Better Auth option names (`advanced.defaultCookieAttributes`, `rateLimit.customRules`) and client method `requestPasswordReset`; Prisma 7 generated-client import path; ESLint `react/jsx-no-literals` options. Fix against real compiler output, not memory.
Phase 3 prerequisites: scoring core in `src/lib/scoring` with MAX_DAILY_DROP 1.5 verified against docs/fixtures/scoring-fixtures.json.

## History
Phase 0 to Phase 1: docs and skeleton.
