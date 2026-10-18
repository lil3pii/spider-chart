/** True for a unique-constraint violation, including violations of raw partial unique indexes. */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  if (code === "P2002" || code === "23505") return true;
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" && /unique constraint|duplicate key/i.test(message);
}
