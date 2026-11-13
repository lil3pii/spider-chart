// Dedicated integration/live-test database derivation — canonical for the plain-Node tooling
// (openrouter-roundtrip.mjs, dev-isolated.mjs). The TypeScript mirror lives in
// tests/integration/db-isolation.ts; a unit test (tests/unit/db-isolation.test.ts) keeps the two
// implementations in lockstep. Never print URLs: errors name databases and hosts only.
export const INTEGRATION_DB_NAME = "spider_chart_itest_runner";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function parse(url, what) {
  if (!url) throw new Error(`${what} is not set — integration tests refuse to run without it`);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`${what} is not a valid URL — integration tests refuse to run`);
  }
  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error(`${what} must be a postgresql:// URL — integration tests refuse to run`);
  }
  return parsed;
}

/** Derives the dedicated test URL from DATABASE_URL: same local server and credentials, forced database name. */
export function integrationDatabaseUrl(raw) {
  const parsed = parse(raw, "DATABASE_URL");
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(`Integration tests refuse database host "${parsed.hostname}" — the dedicated test database "${INTEGRATION_DB_NAME}" must live on localhost`);
  }
  parsed.pathname = `/${INTEGRATION_DB_NAME}`;
  return parsed.toString();
}

/** Final guard: refuses execution when the resolved target is not the dedicated test database. */
export function assertIntegrationDatabase(resolved) {
  const parsed = parse(resolved, "Resolved test database URL");
  const name = parsed.pathname.replace(/^\//, "");
  if (name !== INTEGRATION_DB_NAME) {
    throw new Error(`Refusing to run against database "${name}" — expected the dedicated "${INTEGRATION_DB_NAME}"`);
  }
}
