// Runs once when the server starts. A missing or malformed master key stops the app (docs/SECURITY.md section 3).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertEncryptionConfigured } = await import("@/lib/crypto/keys");
    assertEncryptionConfigured();
  }
}
