import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupTestUsers, hasDatabase, uniqueEmail } from "./helpers";

describe.skipIf(!hasDatabase)("database constraints (docs/DATABASE.md, prisma/sql/constraints.sql)", () => {
  afterAll(cleanupTestUsers);

  it("has every rule of the migration history installed", async () => {
    const { getDb } = await import("@/lib/db/client");
    const dir = join(process.cwd(), "prisma", "migrations");
    const folder = readdirSync(dir).find((f) => f.endsWith("_db_constraints")) as string;
    const sql = readFileSync(join(dir, folder, "migration.sql"), "utf8");
    const constraints = [...sql.matchAll(/ADD CONSTRAINT "(\w+)"/g)].map((m) => m[1] as string);
    const indexes = [...sql.matchAll(/CREATE UNIQUE INDEX "(\w+)"/g)].map((m) => m[1] as string);
    expect(constraints.length).toBeGreaterThan(10);
    const hint = "The database does not match the repository's migrations. Fix: npm run db:reset";
    for (const name of constraints) {
      const rows = await getDb().$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_constraint WHERE conname = ${name}`;
      expect(rows[0]?.n, `constraint ${name} is not installed. ${hint}`).toBe(1);
    }
    for (const name of indexes) {
      const rows = await getDb().$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_indexes WHERE indexname = ${name}`;
      expect(rows[0]?.n, `index ${name} is not installed. ${hint}`).toBe(1);
    }
  });

  async function setup() {
    const { getDb } = await import("@/lib/db/client");
    const db = getDb();
    const user = await db.user.create({ data: { id: crypto.randomUUID(), name: "T", email: uniqueEmail() } });
    const field = (overrides: Record<string, unknown> = {}) => ({
      userId: user.id, name: `Field ${crypto.randomUUID()}`, color: "#112233", ...overrides,
    });
    return { db, user, field };
  }

  it("rejects out-of-range difficulty and importance", async () => {
    const { db, field } = await setup();
    await expect(db.field.create({ data: field({ difficulty: 11 }) })).rejects.toThrow();
    await expect(db.field.create({ data: field({ difficulty: 0 }) })).rejects.toThrow();
    await expect(db.field.create({ data: field({ importanceWeight: 3 }) })).rejects.toThrow();
    await expect(db.field.create({ data: field({ difficulty: 10, importanceWeight: 2 }) })).resolves.toBeTruthy();
  });

  it("rejects a malformed color", async () => {
    const { db, field } = await setup();
    await expect(db.field.create({ data: field({ color: "red" }) })).rejects.toThrow();
  });

  it("enforces unique active sibling names, case-insensitively, but allows reuse after archiving", async () => {
    const { db, field } = await setup();
    const first = await db.field.create({ data: field({ name: "Health" }) });
    await expect(db.field.create({ data: field({ name: "health" }) })).rejects.toThrow();
    await db.field.update({ where: { id: first.id }, data: { archivedAt: new Date() } });
    await expect(db.field.create({ data: field({ name: "Health" }) })).resolves.toBeTruthy();
  });

  it("allows the same name under different parents", async () => {
    const { db, field } = await setup();
    const a = await db.field.create({ data: field({ name: "A" }) });
    const b = await db.field.create({ data: field({ name: "B" }) });
    await db.field.create({ data: field({ name: "Notes", parentId: a.id, depth: 1 }) });
    await expect(db.field.create({ data: field({ name: "Notes", parentId: b.id, depth: 1 }) })).resolves.toBeTruthy();
  });

  async function entryFixture() {
    const ctx = await setup();
    const field = await ctx.db.field.create({ data: ctx.field() });
    const event = await ctx.db.activityEvent.create({
      data: { userId: ctx.user.id, localDate: new Date("2026-10-17"), occurredAt: new Date(), description: "x", fingerprint: crypto.randomUUID(), source: "manual" },
    });
    const entry = (overrides: Record<string, unknown> = {}) => ({
      userId: ctx.user.id, fieldId: field.id, activityEventId: event.id, localDate: new Date("2026-10-17"),
      completion: "complete" as const, expectation: "none" as const, difficultyApplied: 5, computedScore: 8.9,
      rulesVersion: "scoring-v1", status: "confirmed" as const, reasoning: "r", evidence: ["e"], confidence: 0.9, ...overrides,
    });
    return { ...ctx, field, event, entry };
  }

  it("keeps assessment fields consistent", async () => {
    const { db, entry } = await entryFixture();
    await expect(db.scoreEntry.create({ data: entry({ completion: "partial" }) })).rejects.toThrow();
    await expect(db.scoreEntry.create({ data: entry({ partialRatio: 0.5 }) })).rejects.toThrow();
    await expect(db.scoreEntry.create({ data: entry({ completion: "partial", partialRatio: 0.6 }) })).rejects.toThrow();
    await expect(db.scoreEntry.create({ data: entry({ computedScore: 10.5 }) })).rejects.toThrow();
  });

  it("allows one live entry per activity and field, and a new one after rejection", async () => {
    const { db, entry } = await entryFixture();
    const first = await db.scoreEntry.create({ data: entry() });
    await expect(db.scoreEntry.create({ data: entry() })).rejects.toThrow();
    await db.scoreEntry.update({ where: { id: first.id }, data: { status: "rejected" } });
    await expect(db.scoreEntry.create({ data: entry() })).resolves.toBeTruthy();
  });

  it("allows only one default provider connection per user", async () => {
    const { db, user } = await setup();
    const connection = (label: string, isDefault: boolean) => ({
      userId: user.id, provider: "openrouter" as const, label, encryptedKey: "v1.1.x.y.z", keyVersion: 1, keyLast4: "abcd", isDefault,
    });
    await db.providerConnection.create({ data: connection("one", true) });
    await expect(db.providerConnection.create({ data: connection("two", true) })).rejects.toThrow();
    await expect(db.providerConnection.create({ data: connection("three", false) })).resolves.toBeTruthy();
  });

  it("deletes a user together with fields, activities and score entries (NoAction design)", async () => {
    const { db, user, entry } = await entryFixture();
    await db.scoreEntry.create({ data: entry() });
    await expect(db.user.delete({ where: { id: user.id } })).resolves.toBeTruthy();
    expect(await db.field.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.scoreEntry.count({ where: { userId: user.id } })).toBe(0);
  });
});
