// Removes ONLY test-owned records from the DEDICATED integration-test database (D-79/D-80):
// users with the itest- prefix (cascades to conversations, connections, fields, activities, scores,
// usage records) and catalog fixture rows (modelId starting "vendor/"). Guarded: refuses any target
// that is not the dedicated database. Run from the repo root: npm run test:db:cleanup
import { config } from "dotenv";
import { Client } from "pg";
import { assertIntegrationDatabase, INTEGRATION_DB_NAME, integrationDatabaseUrl } from "../tests/integration/db-isolation";

async function main(): Promise<void> {
  config({ path: [".env.local", ".env"], quiet: true });

  let dedicated = "";
  try {
    dedicated = integrationDatabaseUrl(process.env.DATABASE_URL);
    assertIntegrationDatabase(dedicated);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }

  const client = new Client({ connectionString: dedicated });
  await client.connect();
  try {
    const users = await client.query(`DELETE FROM "User" WHERE email LIKE $1 RETURNING id`, ["itest-%"]);
    const fixtures = await client.query(`DELETE FROM "ModelCatalog" WHERE "modelId" LIKE 'vendor/%' RETURNING id`);
    console.log(`cleanup on "${INTEGRATION_DB_NAME}": users deleted=${users.rowCount ?? 0}, catalog fixtures deleted=${fixtures.rowCount ?? 0}`);
  } finally {
    await client.end();
  }
}

void main();
