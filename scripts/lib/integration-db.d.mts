// Type declarations for the plain-Node mirror of the integration-database guard (D-79/D-80).
// The canonical TypeScript version lives in tests/integration/db-isolation.ts; a unit test keeps
// the two implementations in lockstep (tests/unit/db-isolation.test.ts).
export const INTEGRATION_DB_NAME: string;
export function integrationDatabaseUrl(raw: string | undefined): string;
export function assertIntegrationDatabase(resolved: string): void;
