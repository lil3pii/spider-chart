// Integration tests need a migrated database and auth secrets in .env.local (see README).
process.env.APP_BASE_URL ??= "http://localhost:3000";

export const hasDatabase = Boolean(process.env.DATABASE_URL) && Boolean(process.env.BETTER_AUTH_SECRET);
export const TEST_EMAIL_PREFIX = "itest-";
export const TEST_PASSWORD = "integration-test-password-1";

export function uniqueEmail(): string {
  return `${TEST_EMAIL_PREFIX}${crypto.randomUUID()}@example.test`;
}

/** Removes every user created by tests (cascades to all owned rows, which also exercises the delete design). */
export async function cleanupTestUsers(): Promise<void> {
  const { getDb } = await import("@/lib/db/client");
  await getDb().user.deleteMany({ where: { email: { startsWith: TEST_EMAIL_PREFIX } } });
}

/** Removes the catalog rows seeded by integration-test fixtures (modelId "vendor/…") — never real provider data. */
export async function cleanupTestCatalogFixtures(): Promise<void> {
  const { getDb } = await import("@/lib/db/client");
  await getDb().modelCatalog.deleteMany({ where: { modelId: { startsWith: "vendor/" } } });
}

/** Full integration-test cleanup: test-owned users (cascades) + test-owned catalog fixtures (D-79). */
export async function cleanupIntegrationData(): Promise<void> {
  await cleanupTestUsers();
  await cleanupTestCatalogFixtures();
}

/** Builds a Cookie request header from the Set-Cookie headers of an auth response. */
export function cookieHeaderFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

export async function signUpUser(email = uniqueEmail()) {
  const { getAuth } = await import("@/lib/auth/auth");
  const response = await getAuth().api.signUpEmail({
    body: { name: "Integration Test", email, password: TEST_PASSWORD },
    asResponse: true,
  });
  const body = (await response.json()) as { user?: { id: string } };
  return { email, response, userId: body.user?.id ?? "", cookie: cookieHeaderFrom(response) };
}
