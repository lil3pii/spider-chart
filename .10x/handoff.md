# Handoff

Run `npm run verify`; send the first failing step in full, plus `.local/spike-auth-report.json`.
Likely failures: Prisma typing in confirm.ts / scores.ts, `$queryRaw` row lock cast, `vi.mock` of the snapshots module in confirm-api.test.ts, react-hooks lint in ChatPanel/EntryActions, jsx-no-literals.
Please also do one real chat round trip (settings: key + model, then chat) and accept a proposal.
Next: Phase 8 (animations, theme and font customization, reduced motion) after verify is green; second provider adapter (REQ-PRV-01) when you tell me which key you have.
