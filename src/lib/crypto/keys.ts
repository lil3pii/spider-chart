// Encryption of provider API keys at rest (docs/SECURITY.md section 3).
// AES-256-GCM, random 96-bit IV per encryption, 128-bit tag, associated data binds a ciphertext to its row.
// Stored format: v1.<keyVersion>.<iv>.<ciphertext>.<tag>   (base64url parts)
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type CryptoErrorCode = "key_missing" | "key_invalid" | "format_invalid" | "unknown_key_version" | "auth_failed";

/** Messages are fixed strings: they never contain keys, ciphertexts or environment values. */
export class CryptoError extends Error {
  readonly code: CryptoErrorCode;
  constructor(code: CryptoErrorCode, message: string) {
    super(message);
    this.name = "CryptoError";
    this.code = code;
  }
}

export type Keyring = { currentVersion: number; keys: Map<number, Buffer> };

function decodeKey(name: string, raw: string | undefined): Buffer {
  if (!raw) throw new CryptoError("key_missing", `${name} is not set`);
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new CryptoError("key_invalid", `${name} must be base64 for exactly 32 bytes`);
  return key;
}

function decodeVersion(name: string, raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === "") return fallback;
  const version = Number(raw);
  if (!Number.isInteger(version) || version < 1) throw new CryptoError("key_invalid", `${name} must be a positive integer`);
  return version;
}

/**
 * Reads the master key (and an optional previous key for rotation) from the environment.
 * APP_ENCRYPTION_KEY / APP_ENCRYPTION_KEY_VERSION: current key; used for all new encryptions.
 * APP_ENCRYPTION_KEY_PREVIOUS / APP_ENCRYPTION_KEY_PREVIOUS_VERSION: still accepted for decryption.
 */
export function loadKeyring(env: Record<string, string | undefined> = process.env): Keyring {
  const currentVersion = decodeVersion("APP_ENCRYPTION_KEY_VERSION", env.APP_ENCRYPTION_KEY_VERSION, 1);
  const keys = new Map<number, Buffer>([[currentVersion, decodeKey("APP_ENCRYPTION_KEY", env.APP_ENCRYPTION_KEY)]]);
  if (env.APP_ENCRYPTION_KEY_PREVIOUS) {
    const previousVersion = decodeVersion("APP_ENCRYPTION_KEY_PREVIOUS_VERSION", env.APP_ENCRYPTION_KEY_PREVIOUS_VERSION, currentVersion - 1);
    if (previousVersion === currentVersion) throw new CryptoError("key_invalid", "Previous and current key versions must differ");
    keys.set(previousVersion, decodeKey("APP_ENCRYPTION_KEY_PREVIOUS", env.APP_ENCRYPTION_KEY_PREVIOUS));
  }
  return { currentVersion, keys };
}

let cached: Keyring | undefined;

export function getKeyring(): Keyring {
  cached ??= loadKeyring();
  return cached;
}

/** For tests that change the environment. */
export function resetKeyringCache(): void {
  cached = undefined;
}

/** Called at server start (src/instrumentation.ts): the app must not run without a valid master key (fail closed). */
export function assertEncryptionConfigured(): void {
  getKeyring();
}

export function encryptSecret(plaintext: string, associatedData: string, ring: Keyring = getKeyring()): string {
  const key = ring.keys.get(ring.currentVersion) as Buffer;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(associatedData, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", String(ring.currentVersion), iv.toString("base64url"), ciphertext.toString("base64url"), tag.toString("base64url")].join(".");
}

export function decryptSecret(stored: string, associatedData: string, ring: Keyring = getKeyring()): string {
  const parts = stored.split(".");
  if (parts.length !== 5 || parts[0] !== "v1") throw new CryptoError("format_invalid", "Unsupported ciphertext format");
  const [, versionText, ivText, ciphertextText, tagText] = parts as [string, string, string, string, string];
  const version = Number(versionText);
  const key = Number.isInteger(version) ? ring.keys.get(version) : undefined;
  if (!key) throw new CryptoError("unknown_key_version", "No key is available for this ciphertext version");

  try {
    const iv = Buffer.from(ivText, "base64url");
    const tag = Buffer.from(tagText, "base64url");
    if (iv.length !== 12 || tag.length !== 16) throw new Error("bad lengths");
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
    decipher.setAAD(Buffer.from(associatedData, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    // Wrong key, wrong associated data, tampering and malformed parts are deliberately indistinguishable.
    throw new CryptoError("auth_failed", "The stored secret could not be decrypted");
  }
}

/** Associated data for a provider connection row: binds the ciphertext to its owner and id. */
export const connectionAad = (userId: string, connectionId: string) => `${userId}|${connectionId}`;

export const keyLast4 = (secret: string) => secret.slice(-4);

/** Display mask. Only the last four characters of the secret are ever shown. */
export const maskKey = (last4: string) => `\u2022\u2022\u2022\u2022${last4}`;
