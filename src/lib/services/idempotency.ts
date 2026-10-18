import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/errors";
import { HttpError } from "@/lib/http/errors";

const TTL_MS = 24 * 60 * 60 * 1000;

export type Stored<T> = { status: number; body: T; replayed: boolean };

/**
 * Runs `execute` once per (user, key). A repeat with the same body returns the stored response; the same key with a
 * different body is an `idempotency-conflict`. Two truly simultaneous first requests may both execute; callers must
 * therefore be safe to run twice (manual logging is, because activities merge by fingerprint).
 */
export async function runIdempotent<T>(
  userId: string,
  key: string,
  requestHash: string,
  execute: () => Promise<{ status: number; body: T }>,
): Promise<Stored<T>> {
  const db = getDb();
  const lookup = () => db.idempotencyRecord.findUnique({ where: { userId_key: { userId, key } } });

  const existing = await lookup();
  if (existing && existing.expiresAt > new Date()) {
    if (existing.requestHash !== requestHash) throw new HttpError("idempotency-conflict", "This Idempotency-Key was already used with a different request");
    return { status: existing.statusCode, body: existing.responseJson as unknown as T, replayed: true };
  }
  if (existing) await db.idempotencyRecord.delete({ where: { id: existing.id } });

  const result = await execute();
  try {
    await db.idempotencyRecord.create({
      data: { userId, key, requestHash, statusCode: result.status, responseJson: result.body as unknown as Prisma.InputJsonValue, expiresAt: new Date(Date.now() + TTL_MS) },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await lookup();
    if (raced) return { status: raced.statusCode, body: raced.responseJson as unknown as T, replayed: true };
  }
  return { ...result, replayed: false };
}
