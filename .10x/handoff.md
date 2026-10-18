# Handoff

Owner runs: `npm install` (no new deps), `npm run verify`. Send back: full output, `.local/spike-auth-report.json`.
Likely first failures: react-hooks lint rules on Workspace effect, Prisma `Json` null handling, `/api/v1/fields/[id]` import path in tests, jsx-no-literals on the new components, Next route-handler param typing for `authed<Params>`.
Next: Phase 4 = manual logging (POST /activities using scoring core + rebuildFieldSnapshots), trend endpoint, detail panel, subcharts, notes, Recharts trend charts.
