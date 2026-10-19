# Handoff

Before `npm run verify`: (1) add APP_ENCRYPTION_KEY to .env.local, (2) run `npm run db:migrate` and name it provider_context_breadth (adds ProviderConnection.contextBreadth and regenerates the Prisma client). Without the migration, typecheck and the integration tests fail on the new column.
Send back: first failing step's full output, `.local/spike-auth-report.json`.
Likely failures: Prisma/TS typing in connections.ts and models.ts, react-hooks lint in ModelPicker, jsx-no-literals, route-handler param typing under `next build`, `bundle:scan` false positives.
Optional: OPENROUTER_API_KEY (+ OPENROUTER_TEST_MODEL) enables the live adapter test.
Next: Phase 6 (AI chat and memory) needs a green verify and one working connection with a chosen model.
