# Handoff

Owner runs `npm run verify` (no new dependencies). Send back the first failing step's full output, plus `.local/spike-auth-report.json`.
Likely failures: typecheck (generic casts, Prisma Json handling, route handler param types under `next build`), react-hooks lint on new components, jsx-no-literals, integration tests against real Prisma behaviour (partial unique index violations, Json null handling).
Next: Phase 5 (provider layer and API keys) after verify is green.
