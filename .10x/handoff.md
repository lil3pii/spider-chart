# Handoff

IMPORTANT first step (database): delete your local `prisma\migrations` folder before extracting this zip, which now ships the migrations. Then run `npm run db:reset` and `npm run db:status`. Then `npx prisma migrate dev` must say the schema is already in sync; if it wants to create a migration, send that SQL.
Then `npm run verify`. Send back the first failing step in full and `.local/spike-auth-report.json`.
Likely failures: baseline SQL drift (see above), Prisma `distinct` ordering in getChatState/trends, typing of Prisma inputs in chat.ts, react-hooks lint in ChatPanel/MemoryManager, jsx-no-literals.
Optional live checks: OPENROUTER_API_KEY (+ OPENROUTER_TEST_MODEL) for the adapter test; then use the chat panel for one real round trip.
Next: Phase 7 (confirm, reject, flag, correct proposals; snapshots from confirmed entries; fault injection) after verify is green.
