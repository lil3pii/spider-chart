// Dedicated integration-test database (decision D-79). Integration tests must never touch the normal
// development database. The dedicated database is derived from DATABASE_URL by swapping ONLY the
// database name on the same local server; the guard aborts the whole suite BEFORE any test module or
// write when the target cannot be proven to be the dedicated database. URLs are never printed:
// errors name databases and hosts only, never credentials.
export const INTEGRATION_DB_NAME = "spider_chart_itest_runner";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function parse(url: string | undefined, what: string): URL {
  if (!url) throw new Error(`${what} is not set — integration tests refuse to run without it`);
  let parsed: URL;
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

/** Derives the dedicated integration-test URL from DATABASE_URL: same local server and credentials, forced database name. */
export function integrationDatabaseUrl(raw: string | undefined): string {
  const parsed = parse(raw, "DATABASE_URL");
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(`Integration tests refuse database host "${parsed.hostname}" — the dedicated test database "${INTEGRATION_DB_NAME}" must live on localhost`);
  }
  parsed.pathname = `/${INTEGRATION_DB_NAME}`;
  return parsed.toString();
}

/** Final guard: refuses test execution when the resolved target is not the dedicated test database. */
export function assertIntegrationDatabase(resolved: string): void {
  const parsed = parse(resolved, "Resolved test database URL");
  const name = parsed.pathname.replace(/^\//, "");
  if (name !== INTEGRATION_DB_NAME) {
    throw new Error(`Refusing to run integration tests against database "${name}" — expected the dedicated "${INTEGRATION_DB_NAME}"`);
  }
}
