// R-05 regression (decision D-68): password-reset tokens are stored as a SHA-256 digest of the full
// identifier through the library's supported option `verification.storeIdentifier`. The raw token must
// never appear in any Verification row, while the reset flow itself keeps working with the raw token.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupTestUsers, hasDatabase, signUpUser, TEST_PASSWORD, uniqueEmail } from "./helpers";

/** Mirrors the library's storage transform for the reset-password prefix (verification-token-storage). */
function hashedIdentifier(rawIdentifier: string): string {
  return createHash("sha256").update(rawIdentifier).digest("base64url");
}

/** Requests a reset and reads the raw token from the local outbox email (never logged). */
async function readResetTokenFromOutbox(email: string): Promise<string> {
  const { getAuth } = await import("@/lib/auth/auth");
  const { OUTBOX_DIR } = await import("@/lib/email/transport");
  const { readdir: listDir } = await import("node:fs/promises");
  const before = new Set(await listDir(OUTBOX_DIR).catch(() => [] as string[]));
  await getAuth().api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } });
  let message: { to: string; text: string } | undefined;
  for (let attempt = 0; attempt < 20 && !message; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const files = (await readdir(OUTBOX_DIR).catch(() => [] as string[])).filter((f) => !before.has(f));
    for (const file of files) {
      const parsed = JSON.parse(await readFile(join(OUTBOX_DIR, file), "utf8")) as { to: string; text: string };
      if (parsed.to === email) message = parsed;
    }
  }
  expect(message, "reset email should appear in the outbox").toBeDefined();
  const url = /https?:\/\/\S+/.exec(message?.text ?? "")?.[0] ?? "";
  const token = /\/reset-password\/([^/?\s]+)/.exec(url)?.[1] ?? "";
  expect(token.length).toBeGreaterThan(10);
  return token;
}

describe.skipIf(!hasDatabase)("R-05: reset tokens are stored hashed (D-68)", () => {
  afterAll(() => cleanupTestUsers());

  it("never persists the raw reset token and stores the documented digest instead", async () => {
    const { getDb } = await import("@/lib/db/client");
    const { email, userId } = await signUpUser();
    const token = await readResetTokenFromOutbox(email);

    const rows = await getDb().verification.findMany({ where: { value: userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.identifier).not.toContain(token);
    expect(rows[0]?.identifier).toBe(hashedIdentifier(`reset-password:${token}`));

    // And a raw-token search across the whole table finds nothing for this token.
    const leaky = await getDb().verification.findMany();
    expect(leaky.some((r) => r.identifier.includes(token) || r.value.includes(token))).toBe(false);
  });

  it("completes a reset with the raw token, consumes the row, and rejects replay and unknown tokens", async () => {
    const { getAuth } = await import("@/lib/auth/auth");
    const { getDb } = await import("@/lib/db/client");
    const { email } = await signUpUser();
    const token = await readResetTokenFromOutbox(email);
    const newPassword = `reset-${crypto.randomUUID()}A1longenough`;

    const ok = await getAuth().api.resetPassword({ body: { newPassword, token }, asResponse: true });
    expect(ok.status).toBe(200);
    expect(
      await getDb().verification.findMany({ where: { identifier: hashedIdentifier(`reset-password:${token}`) } }),
    ).toHaveLength(0);

    const oldSignIn = await getAuth().api.signInEmail({ body: { email, password: TEST_PASSWORD }, asResponse: true });
    expect(oldSignIn.status).toBeGreaterThanOrEqual(400);
    const newSignIn = await getAuth().api.signInEmail({ body: { email, password: newPassword }, asResponse: true });
    expect(newSignIn.status).toBe(200);

    const replay = await getAuth().api.resetPassword({ body: { newPassword, token }, asResponse: true });
    expect(replay.status).toBeGreaterThanOrEqual(400);
    const unknown = await getAuth().api.resetPassword({ body: { newPassword, token: "not-a-real-token-value" }, asResponse: true });
    expect(unknown.status).toBeGreaterThanOrEqual(400);
  });

  it("consumes a token atomically when two resets race with the same token", async () => {
    const { getAuth } = await import("@/lib/auth/auth");
    const { email } = await signUpUser();
    const token = await readResetTokenFromOutbox(email);
    const newPassword = `reset-${crypto.randomUUID()}A1longenough`;

    const attempts = await Promise.all([
      getAuth().api.resetPassword({ body: { newPassword, token }, asResponse: true }),
      getAuth().api.resetPassword({ body: { newPassword, token }, asResponse: true }),
    ]);
    const statuses = attempts.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses[0]).toBe(200);
    expect(statuses[1]).toBeGreaterThanOrEqual(400);
  });
});
