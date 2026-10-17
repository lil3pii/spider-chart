// Argon2id password hashing (REQ-AUTH-02). @node-rs/argon2 defaults to Argon2id; tests assert the "$argon2id$" prefix.
// Parameters start at the OWASP minimum (19 MiB, 2 iterations, parallelism 1) and are tuned in Phase 10.
import { hash, verify } from "@node-rs/argon2";

export const ARGON2_PREFIX = "$argon2id$";

const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

/** Returns false for a wrong password and for a malformed stored hash; never throws. */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}
