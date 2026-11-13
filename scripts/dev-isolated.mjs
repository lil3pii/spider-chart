// Starts `next dev` against the DEDICATED integration-test database (D-79/D-80). The URL is derived
// from DATABASE_URL (.env.local) by swapping only the database name; it is never printed. Next.js
// does not override an already-set process env var, so the server connects to the dedicated database.
// Run from the repo root: npm run dev:test
import { spawn } from "node:child_process";
import { config } from "dotenv";
import { assertIntegrationDatabase, INTEGRATION_DB_NAME, integrationDatabaseUrl } from "./lib/integration-db.mjs";

config({ path: [".env.local", ".env"], quiet: true });

let dedicated = "";
try {
  dedicated = integrationDatabaseUrl(process.env.DATABASE_URL);
  assertIntegrationDatabase(dedicated);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
console.log(`starting next dev on the dedicated integration-test database "${INTEGRATION_DB_NAME}"`);
const child = spawn("npx", ["next", "dev"], { stdio: "inherit", shell: true, env: { ...process.env, DATABASE_URL: dedicated } });
child.on("exit", (code) => process.exit(code ?? 0));
