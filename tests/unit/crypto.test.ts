import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CryptoError, connectionAad, decryptSecret, encryptSecret, keyLast4, loadKeyring, maskKey } from "@/lib/crypto/keys";

const b64 = (bytes: Buffer) => bytes.toString("base64");
const ring = (version = 1) => loadKeyring({ APP_ENCRYPTION_KEY: b64(randomBytes(32)), APP_ENCRYPTION_KEY_VERSION: String(version) });
const AAD = connectionAad("user-1", "conn-1");
// Built from parts so no key-shaped literal sits in the repository (the secret scan would flag it).
const SECRET = ["sk-or", "v1", "CANARY0123456789abcdef"].join("-");

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof CryptoError ? error.code : "other";
  }
  return "none";
}

describe("provider key encryption (REQ-KEY-03)", () => {
  it("round-trips and never stores the plaintext", () => {
    const r = ring();
    const stored = encryptSecret(SECRET, AAD, r);
    expect(stored.startsWith("v1.1.")).toBe(true);
    expect(stored.split(".")).toHaveLength(5);
    expect(stored.includes(SECRET)).toBe(false);
    expect(stored.includes("CANARY")).toBe(false);
    expect(decryptSecret(stored, AAD, r)).toBe(SECRET);
  });

  it("uses a fresh IV each time", () => {
    const r = ring();
    expect(encryptSecret(SECRET, AAD, r)).not.toBe(encryptSecret(SECRET, AAD, r));
  });

  it("detects tampering with any part", () => {
    const r = ring();
    const parts = encryptSecret(SECRET, AAD, r).split(".");
    for (const index of [2, 3, 4]) {
      const copy = [...parts];
      const original = copy[index] as string;
      copy[index] = (original.startsWith("A") ? "B" : "A") + original.slice(1);
      expect(codeOf(() => decryptSecret(copy.join("."), AAD, r))).toBe("auth_failed");
    }
  });

  it("is bound to its row: another user or connection cannot decrypt a copied ciphertext", () => {
    const r = ring();
    const stored = encryptSecret(SECRET, AAD, r);
    expect(codeOf(() => decryptSecret(stored, connectionAad("user-2", "conn-1"), r))).toBe("auth_failed");
    expect(codeOf(() => decryptSecret(stored, connectionAad("user-1", "conn-2"), r))).toBe("auth_failed");
  });

  it("fails with the wrong master key, with an unknown version, and on malformed input", () => {
    const stored = encryptSecret(SECRET, AAD, ring());
    expect(codeOf(() => decryptSecret(stored, AAD, ring()))).toBe("auth_failed");
    expect(codeOf(() => decryptSecret(stored.replace("v1.1.", "v1.9."), AAD, ring()))).toBe("unknown_key_version");
    expect(codeOf(() => decryptSecret("garbage", AAD, ring()))).toBe("format_invalid");
    expect(codeOf(() => decryptSecret("v2.1.a.b.c", AAD, ring()))).toBe("format_invalid");
  });

  it("supports rotation: new key encrypts, previous key still decrypts old values", () => {
    const oldKey = randomBytes(32);
    const newKey = randomBytes(32);
    const oldRing = loadKeyring({ APP_ENCRYPTION_KEY: b64(oldKey), APP_ENCRYPTION_KEY_VERSION: "1" });
    const rotated = loadKeyring({
      APP_ENCRYPTION_KEY: b64(newKey), APP_ENCRYPTION_KEY_VERSION: "2",
      APP_ENCRYPTION_KEY_PREVIOUS: b64(oldKey), APP_ENCRYPTION_KEY_PREVIOUS_VERSION: "1",
    });
    const oldValue = encryptSecret(SECRET, AAD, oldRing);
    expect(decryptSecret(oldValue, AAD, rotated)).toBe(SECRET);
    const fresh = encryptSecret(SECRET, AAD, rotated);
    expect(fresh.startsWith("v1.2.")).toBe(true);
    expect(codeOf(() => decryptSecret(fresh, AAD, oldRing))).toBe("unknown_key_version");
  });

  it("refuses to load an invalid or missing master key without echoing it", () => {
    expect(codeOf(() => loadKeyring({}))).toBe("key_missing");
    expect(codeOf(() => loadKeyring({ APP_ENCRYPTION_KEY: b64(randomBytes(16)) }))).toBe("key_invalid");
    expect(codeOf(() => loadKeyring({ APP_ENCRYPTION_KEY: b64(randomBytes(32)), APP_ENCRYPTION_KEY_VERSION: "0" }))).toBe("key_invalid");
    const leaked = b64(randomBytes(16));
    try {
      loadKeyring({ APP_ENCRYPTION_KEY: leaked });
    } catch (error) {
      expect((error as Error).message.includes(leaked)).toBe(false);
    }
  });

  it("errors never contain the secret or the ciphertext", () => {
    const r = ring();
    const stored = encryptSecret(SECRET, AAD, r);
    try {
      decryptSecret(stored, "other-aad", r);
    } catch (error) {
      const message = (error as Error).message;
      expect(message.includes(SECRET)).toBe(false);
      expect(message.includes(stored)).toBe(false);
    }
  });

  it("builds a mask from the last four characters only", () => {
    expect(keyLast4(SECRET)).toBe("cdef");
    expect(maskKey("cdef")).toBe("\u2022\u2022\u2022\u2022cdef");
    expect(maskKey(keyLast4(SECRET)).includes("CANARY")).toBe(false);
  });
});
