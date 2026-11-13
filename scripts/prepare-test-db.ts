// Provisions the dedicated integration-test database (decision D-79): creates it on the LOCAL
// server when missing (additive — no other database is ever touched) and applies the committed
// migrations with `prisma migrate deploy`. Never prints the URL or credentials.
// Run from the repo root: npm run test:db:prepare
import { spawnSync } from "node:child_process";
import { config } from "dotenv";
import { Client } from "pg";
import { INTEGRATION_DB_NAME, integrationDatabaseUrl } from "../tests/integration/db-isolation";

async function main(): Promise<void> {
  config({ path: [".env.local", ".env"], quiet: true });

  let dedicated = "";
  try {
    dedicated = integrationDatabaseUrl(process.env.DATABASE_URL);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    console.error("Fix DATABASE_URL (or create .env.local from .env.example) and run this script again.");
    process.exit(2);
  }

  // Same local server and credentials as DATABASE_URL, administrative "postgres" database for CREATE.
  const admin = new URL(dedicated);
  admin.pathname = "/postgres";
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  const existing = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [INTEGRATION_DB_NAME]);
  if (existing.rowCount === 0) {
    await client.query(`CREATE DATABASE "${INTEGRATION_DB_NAME}"`);
    console.log(`created integration test database "${INTEGRATION_DB_NAME}"`);
  } else {
    console.log(`integration test database "${INTEGRATION_DB_NAME}" already exists`);
  }
  await client.end();

  // Apply the committed, additive migrations to the dedicated database only.
  const applied = spawnSync("npx", ["prisma", "migrate", "deploy"], {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, DATABASE_URL: dedicated },
  });
  process.exit(applied.status ?? 1);
}

void main();
