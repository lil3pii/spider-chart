// SPIKE for decision D-05: does Better Auth work with our Argon2id hasher, revocable DB sessions, safe cookies,
// and what does it do with reset tokens? Findings are written to .local/spike-auth-report.json for the project owner.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ARGON2_PREFIX } from "@/lib/auth/password";
import { cleanupIntegrationData, cookieHeaderFrom, hasDatabase, signUpUser, TEST_PASSWORD, uniqueEmail } from "./helpers";

const findings: Record<string, unknown> = { generatedAt: new Date().toISOString() };

describe.skipIf(!hasDatabase)("D-05 spike: Better Auth + Argon2id", () => {
  afterAll(async () => {
    await cleanupIntegrationData();
    await mkdir(join(process.cwd(), ".local"), { recursive: true });
    await writeFile(join(process.cwd(), ".local", "spike-auth-report.json"), JSON.stringify(findings, null, 2), "utf8");
  });

  it("stores credentials hashed with Argon2id via the custom hasher", async () => {
    const { getDb } = await import("@/lib/db/client");
    const { userId, response } = await signUpUser();
    expect(response.status).toBe(200);
    const account = await getDb().account.findFirst({ where: { userId, providerId: "credential" } });
    expect(account?.password?.startsWith(ARGON2_PREFIX)).toBe(true);
    findings.argon2idHasherAccepted = true;
  });

  it("accepts the right password and rejects a wrong one", async () => {
    const { getAuth } = await import("@/lib/auth/auth");
    const { email } = await signUpUser();
    const wrong = await getAuth().api.signInEmail({ body: { email, password: "definitely-wrong-password" }, asResponse: true });
    expect(wrong.status).toBeGreaterThanOrEqual(400);
    const right = await getAuth().api.signInEmail({ body: { email, password: TEST_PASSWORD }, asResponse: true });
    expect(right.status).toBe(200);
  });

  it("sets HttpOnly SameSite=Lax cookies and revokes the session on sign-out", async () => {
    const { getAuth } = await import("@/lib/auth/auth");
    const { getDb } = await import("@/lib/db/client");
    const { email, userId } = await signUpUser();
    const signIn = await getAuth().api.signInEmail({ body: { email, password: TEST_PASSWORD }, asResponse: true });
    const setCookies = signIn.headers.getSetCookie();
    const sessionCookie = setCookies.find((c) => /session_token/i.test(c)) ?? "";
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);
    findings.sessionCookieFlags = { httpOnly: /HttpOnly/i.test(sessionCookie), sameSiteLax: /SameSite=Lax/i.test(sessionCookie), secure: /Secure/i.test(sessionCookie) };

    // Sign-up already created one session (autoSignIn), so this user has two before sign-out. Sign-out must remove
    // exactly the session that was used, physically, and leave the other one untouched.
    const headers = new Headers({ cookie: cookieHeaderFrom(signIn) });
    const active = await getAuth().api.getSession({ headers });
    expect(active?.user.id).toBe(userId);
    const token = active?.session.token ?? "";
    expect(await getDb().session.count({ where: { userId } })).toBe(2);

    await getAuth().api.signOut({ headers });

    expect(await getAuth().api.getSession({ headers })).toBeNull();
    expect(await getDb().session.findUnique({ where: { token } })).toBeNull();
    expect(await getDb().session.count({ where: { userId } })).toBe(1);
    findings.signOutRevokesSession = true;
    findings.signOutHardDeletesRow = true;
  });

  it("issues a 30-minute single-use reset token and reports how it is stored", async () => {
    const { getAuth } = await import("@/lib/auth/auth");
    const { getDb } = await import("@/lib/db/client");
    const { OUTBOX_DIR } = await import("@/lib/email/transport");
    const { email } = await signUpUser(uniqueEmail());

    const before = new Set(await readdir(OUTBOX_DIR).catch(() => [] as string[]));
    await getAuth().api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } });
    // The email is sent without being awaited on the request path; give it a moment.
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
    const token = /reset-password\/([^/?\s]+)/.exec(url)?.[1] ?? "";
    expect(token.length).toBeGreaterThan(10);

    const rows = await getDb().verification.findMany();
    const row = rows.find((r) => r.identifier.includes(token) || r.value.includes(token));
    findings.resetTokenStoredInPlaintext = Boolean(row);
    // R-05 fixed (D-68): the raw token must not appear in any row; the row is found by its documented digest.
    expect(findings.resetTokenStoredInPlaintext).toBe(false);
    const hashedRow = rows.find((r) => r.identifier === createHash("sha256").update(`reset-password:${token}`).digest("base64url"));
    expect(hashedRow, "the reset row must exist under the documented hashed identifier").toBeDefined();
    if (hashedRow) {
      const minutes = (hashedRow.expiresAt.getTime() - Date.now()) / 60_000;
      findings.resetTokenTtlMinutes = Math.round(minutes);
      expect(minutes).toBeGreaterThan(28);
      expect(minutes).toBeLessThanOrEqual(30.5);
    }

    const newPassword = "a-brand-new-password-123";
    const first = await getAuth().api.resetPassword({ body: { newPassword, token }, asResponse: true });
    expect(first.status).toBe(200);
    const second = await getAuth().api.resetPassword({ body: { newPassword: "another-password-456", token }, asResponse: true });
    expect(second.status).toBeGreaterThanOrEqual(400);
    findings.resetTokenSingleUse = true;

    const login = await getAuth().api.signInEmail({ body: { email, password: newPassword }, asResponse: true });
    expect(login.status).toBe(200);
  });
});
