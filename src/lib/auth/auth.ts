// Better Auth configuration (decision D-05). Database sessions, email + password, Argon2id hashing.
// Created lazily so importing this module never requires secrets (keeps `next build` independent of env).
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/lib/db/client";
import { getEmailTransport } from "@/lib/email/transport";
import { getEnv } from "@/lib/env";
import { trustedOriginsFor } from "./trusted-origins";
import { hashPassword, verifyPassword } from "./password";

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const RESET_TOKEN_TTL_SECONDS = 60 * 30;
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

function createAuth() {
  const env = getEnv();
  const isProduction = env.NODE_ENV === "production";

  return betterAuth({
    baseURL: env.APP_BASE_URL,
    secret: env.BETTER_AUTH_SECRET,
    // APP_BASE_URL names one origin, so a server started on another port rejected every mutating auth call
    // with INVALID_ORIGIN — which surfaced as "log out does nothing" and "the account could not be created".
    // The list is therefore static and includes the loopback hosts on the port this process really serves.
    trustedOrigins: trustedOriginsFor({ appBaseUrl: env.APP_BASE_URL, port: env.PORT ? String(env.PORT) : undefined }),
    database: prismaAdapter(getDb(), { provider: "postgresql" }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      resetPasswordTokenExpiresIn: RESET_TOKEN_TTL_SECONDS,
      password: {
        hash: (password) => hashPassword(password),
        verify: ({ password, hash }) => verifyPassword(hash, password),
      },
      sendResetPassword: async ({ user, url }) => {
        // Not awaited on the request path so response time does not reveal whether the account exists.
        void getEmailTransport()
          .send({
            to: user.email,
            subject: "Reset your Spider Chart password",
            text: `Use this link to choose a new password: ${url}\nThe link expires in 30 minutes. If you did not ask for it, ignore this message.`,
          })
          .catch(() => {
            // Never log the URL or token. The failure itself is the only signal.
            console.error("Password reset email could not be delivered");
          });
      },
    },
    verification: {
      // R-05 fix (D-68): the reset token must never sit in plaintext. The library's supported storage
      // layer (verification.storeIdentifier) hashes the full identifier with SHA-256 (base64url) and
      // applies the same transform on find, delete and atomic consume, so lookups keep working. Only
      // the "reset-password:" prefix is hashed; other verification identifiers stay plain. Outstanding
      // plaintext rows remain valid until they expire (30-minute TTL) through the library's plain fallback.
      storeIdentifier: {
        default: "plain",
        overrides: { "reset-password:": "hashed" },
      },
    },
    session: { expiresIn: SESSION_TTL_SECONDS, updateAge: 60 * 60 * 24 },
    advanced: {
      useSecureCookies: isProduction,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 5 },
        "/reset-password": { window: 60, max: 5 },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}
