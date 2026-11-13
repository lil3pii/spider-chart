import { config } from "dotenv";

// Same env files as Next.js and Prisma: .env.local first, then .env.
config({ path: [".env.local", ".env"], quiet: true });

// Dedicated integration-test database (decision D-79): integration tests never touch the normal
// development database. The URL is derived from DATABASE_URL (same local server, forced database
// name) and verified before any test module loads; an unsafe target aborts the suite here. The URL
// is never printed — errors name databases and hosts only. Provisioning: `npm run test:db:prepare`.
import { assertIntegrationDatabase, integrationDatabaseUrl } from "./integration/db-isolation";

const testDatabaseUrl = integrationDatabaseUrl(process.env.DATABASE_URL);
assertIntegrationDatabase(testDatabaseUrl);
process.env.DATABASE_URL = testDatabaseUrl;

// Test-only master key (a fixed, publicly known value). Real keys come from .env.local and are never used in tests unless set there.
process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
