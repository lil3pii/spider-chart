import { afterAll, describe, expect, it } from "vitest";
import { call, type Json } from "./api-helpers";
import { cleanupTestUsers, hasDatabase, signUpUser } from "./helpers";

describe.skipIf(!hasDatabase)("memory (REQ-MEM-01, REQ-MEM-02)", () => {
  afterAll(cleanupTestUsers);

  it("creates user-written items as confirmed and lists them with filters", async () => {
    const { cookie } = await signUpUser();
    const created = await call("POST", "/memory", cookie, { category: "goal", content: "Read more books" });
    expect(created.status).toBe(201);
    expect(created.body?.data).toMatchObject({ category: "goal", source: "user_stated", status: "confirmed" });
    await call("POST", "/memory", cookie, { category: "profile", content: "I work night shifts" });
    expect((await call("GET", "/memory", cookie)).body?.data.total).toBe(2);
    expect((await call("GET", "/memory?category=goal", cookie)).body?.data.total).toBe(1);
    expect((await call("GET", "/memory?status=pending", cookie)).body?.data.total).toBe(0);
  });

  it("keeps assistant suggestions pending until the user confirms them", async () => {
    const { cookie, userId } = await signUpUser();
    const { getDb } = await import("@/lib/db/client");
    const item = await getDb().memoryItem.create({ data: { userId, category: "goal", content: "Maybe learn Spanish", source: "ai_suggested", status: "pending" } });
    expect((await call("GET", "/memory?status=pending", cookie)).body?.data.total).toBe(1);
    const edited = await call("PATCH", `/memory/${item.id}`, cookie, { content: "Learn Spanish this year" });
    expect(edited.body?.data).toMatchObject({ content: "Learn Spanish this year", status: "pending", source: "ai_suggested" });
    const confirmed = await call("PATCH", `/memory/${item.id}`, cookie, { status: "confirmed" });
    expect(confirmed.body?.data).toMatchObject({ status: "confirmed", source: "user_confirmed" });
    expect((await call("PATCH", `/memory/${item.id}`, cookie, { status: "pending" })).status).toBe(400);
  });

  it("validates input", async () => {
    const { cookie } = await signUpUser();
    expect((await call("POST", "/memory", cookie, { category: "goal", content: "" })).status).toBe(400);
    expect((await call("POST", "/memory", cookie, { category: "nonsense", content: "x" })).status).toBe(400);
    expect((await call("POST", "/memory", cookie, { category: "goal", content: "x".repeat(501) })).status).toBe(400);
    expect((await call("POST", "/memory", cookie, { category: "goal", content: "x", source: "system" } as Json)).status).toBe(400);
  });

  it("deletes items, and isolates users", async () => {
    const a = await signUpUser();
    const b = await signUpUser();
    const id = (await call("POST", "/memory", a.cookie, { category: "goal", content: "Private goal" })).body?.data.id as string;
    expect((await call("GET", "/memory", b.cookie)).body?.data.total).toBe(0);
    expect((await call("PATCH", `/memory/${id}`, b.cookie, { content: "hack" })).status).toBe(404);
    expect((await call("DELETE", `/memory/${id}`, b.cookie)).status).toBe(404);
    expect((await call("DELETE", `/memory/${id}`, a.cookie)).status).toBe(204);
    expect((await call("DELETE", `/memory/${id}`, a.cookie)).status).toBe(404);
  });

  it("limits the number of items per user", async () => {
    const { cookie, userId } = await signUpUser();
    const { getDb } = await import("@/lib/db/client");
    await getDb().memoryItem.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ userId, category: "goal" as const, content: `Item ${i}`, source: "user_stated" as const, status: "confirmed" as const })) });
    expect((await call("POST", "/memory", cookie, { category: "goal", content: "one more" })).status).toBe(409);
  });
});
