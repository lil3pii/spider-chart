import { afterAll, describe, expect, it } from "vitest";
import { cleanupTestUsers, hasDatabase, signUpUser } from "./helpers";

type FieldData = { id: string; name: string; depth: number; parentId: string | null; difficulty: number; importanceWeight: number; color: string; archivedAt: string | null };
// Test-only shape: `data` is typed as present because tests read it only after asserting a success status.
type Envelope = {
  status: boolean;
  data: FieldData & { items: FieldData[]; total: number };
  error: { type: string; errors?: { field: string; code: string }[] } | null;
};
const base = "http://localhost:3000/api/v1";

async function api(method: string, path: string, cookie: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
  const url = `${base}${path}`;
  const init: RequestInit = {
    method,
    headers: { cookie, origin: "http://localhost:3000", ...(body ? { "content-type": "application/json" } : {}), ...extraHeaders },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
  const request = new Request(url, init);
  const idMatch = /\/fields\/([^/?]+)/.exec(path);
  const id = idMatch?.[1];
  let response: Response;
  if (path.startsWith("/fields/reorder")) response = await (await import("@/app/api/v1/fields/reorder/route")).POST(request);
  else if (id) {
    const route = await import("@/app/api/v1/fields/[id]/route");
    const handler = { GET: route.GET, PATCH: route.PATCH, DELETE: route.DELETE }[method as "GET" | "PATCH" | "DELETE"];
    response = await handler(request, { params: Promise.resolve({ id }) });
  } else {
    const route = await import("@/app/api/v1/fields/route");
    response = await (method === "POST" ? route.POST(request) : route.GET(request));
  }
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as Envelope | null };
}

describe.skipIf(!hasDatabase)("fields API (REQ-NST-01, REQ-SCR-02)", () => {
  afterAll(cleanupTestUsers);

  const create = async (cookie: string, name: string, extra: Record<string, unknown> = {}) => {
    const res = await api("POST", "/fields", cookie, { name, ...extra });
    return { ...res, id: res.body?.data?.id as string };
  };

  it("requires authentication", async () => {
    const res = await api("GET", "/fields", "");
    expect(res.status).toBe(401);
  });

  it("creates a field with defaults and lists it", async () => {
    const { cookie } = await signUpUser();
    const res = await create(cookie, "Health");
    expect(res.status).toBe(201);
    expect(res.body?.data).toMatchObject({ name: "Health", difficulty: 5, importanceWeight: 1, depth: 0, parentId: null, archivedAt: null });
    expect(res.body?.data.color).toMatch(/^#[0-9a-f]{6}$/);
    const list = await api("GET", "/fields", cookie);
    expect(list.body?.data.items).toHaveLength(1);
    expect(list.body?.data.total).toBe(1);
  });

  it("validates input with field-level errors", async () => {
    const { cookie } = await signUpUser();
    const bad = await api("POST", "/fields", cookie, { name: "X", difficulty: 11 });
    expect(bad.status).toBe(400);
    expect(bad.body?.error?.errors?.some((e) => e.field === "difficulty")).toBe(true);
    expect((await api("POST", "/fields", cookie, { name: "X", surprise: true })).status).toBe(400);
    expect((await api("POST", "/fields", cookie, { name: "  " })).status).toBe(400);
  });

  it("rejects duplicate sibling names case-insensitively but allows them under another parent", async () => {
    const { cookie } = await signUpUser();
    const a = await create(cookie, "Gym");
    const b = await create(cookie, "Study");
    expect((await create(cookie, "gym")).status).toBe(409);
    expect((await create(cookie, "Notes", { parentId: a.id })).status).toBe(201);
    expect((await create(cookie, "Notes", { parentId: b.id })).status).toBe(201);
  });

  it("enforces the nesting depth limit", async () => {
    const { cookie } = await signUpUser();
    let parentId: string | undefined;
    for (let level = 0; level <= 5; level++) {
      const res = await create(cookie, `Level ${level}`, parentId ? { parentId } : {});
      expect(res.status).toBe(201);
      parentId = res.id;
    }
    const tooDeep = await create(cookie, "Level 6", { parentId });
    expect(tooDeep.status).toBe(400);
    expect(tooDeep.body?.error?.errors?.[0]?.code).toBe("TOO_DEEP");
  });

  it("enforces the per-user field limit", async () => {
    const { cookie, userId } = await signUpUser();
    const { getDb } = await import("@/lib/db/client");
    await getDb().field.createMany({ data: Array.from({ length: 100 }, (_, i) => ({ userId, name: `F${i}`, color: "#112233" })) });
    expect((await create(cookie, "One too many")).status).toBe(409);
  });

  it("never exposes or changes another user's fields", async () => {
    const a = await signUpUser();
    const b = await signUpUser();
    const field = await create(a.cookie, "Private");
    expect((await api("GET", `/fields/${field.id}`, b.cookie)).status).toBe(404);
    expect((await api("PATCH", `/fields/${field.id}`, b.cookie, { name: "Hacked" })).status).toBe(404);
    expect((await api("DELETE", `/fields/${field.id}?mode=archive`, b.cookie)).status).toBe(404);
    expect((await api("GET", "/fields", b.cookie)).body?.data.items).toHaveLength(0);
    expect((await create(b.cookie, "Sneaky", { parentId: field.id })).status).toBe(400);
    expect((await api("GET", `/fields/${field.id}`, a.cookie)).body?.data.name).toBe("Private");
    expect((await api("GET", "/fields/not-a-uuid", a.cookie)).status).toBe(404);
  });

  it("records a settings revision on difficulty change but not on rename, and a rename keeps history", async () => {
    const { cookie, userId } = await signUpUser();
    const { getDb } = await import("@/lib/db/client");
    const field = await create(cookie, "Study", { difficulty: 5 });
    const event = await getDb().activityEvent.create({
      data: { userId, localDate: new Date("2026-10-17"), occurredAt: new Date(), description: "x", fingerprint: crypto.randomUUID(), source: "manual" },
    });
    const entry = await getDb().scoreEntry.create({
      data: { userId, fieldId: field.id, activityEventId: event.id, localDate: new Date("2026-10-17"), completion: "complete", expectation: "none", difficultyApplied: 5, computedScore: 8.8889, rulesVersion: "scoring-v1", status: "confirmed", reasoning: "r", evidence: ["e"], confidence: 1 },
    });

    expect((await api("PATCH", `/fields/${field.id}`, cookie, { name: "Deep Study" })).status).toBe(200);
    expect(await getDb().fieldSettingsRevision.count({ where: { fieldId: field.id } })).toBe(0);

    expect((await api("PATCH", `/fields/${field.id}`, cookie, { difficulty: 8 })).status).toBe(200);
    const revisions = await getDb().fieldSettingsRevision.findMany({ where: { fieldId: field.id } });
    expect(revisions).toHaveLength(1);
    expect(revisions[0]?.before).toEqual({ difficulty: 5 });
    expect(revisions[0]?.after).toEqual({ difficulty: 8 });

    const kept = await getDb().scoreEntry.findUnique({ where: { id: entry.id } });
    expect(kept?.fieldId).toBe(field.id);
    expect(kept?.difficultyApplied).toBe(5); // past scores are never rewritten
    expect(kept?.computedScore).toBeCloseTo(8.8889, 3);
  });

  it("refuses to move a field through PATCH", async () => {
    const { cookie } = await signUpUser();
    const a = await create(cookie, "A");
    const b = await create(cookie, "B");
    const res = await api("PATCH", `/fields/${b.id}`, cookie, { parentId: a.id });
    expect(res.status).toBe(400);
    expect(res.body?.error?.errors?.[0]?.code).toBe("USE_REORDER");
  });

  it("archives a subtree, hides it by default, and frees the name", async () => {
    const { cookie } = await signUpUser();
    const parent = await create(cookie, "Gym");
    const child = await create(cookie, "Back", { parentId: parent.id });
    expect((await api("DELETE", `/fields/${parent.id}?mode=archive`, cookie)).status).toBe(204);
    expect((await api("GET", "/fields", cookie)).body?.data.items).toHaveLength(0);
    const all = await api("GET", "/fields?includeArchived=true", cookie);
    expect(all.body?.data.items).toHaveLength(2);
    expect(all.body?.data.items.every((f) => f.archivedAt !== null)).toBe(true);
    expect((await api("PATCH", `/fields/${child.id}`, cookie, { name: "Renamed" })).status).toBe(409);
    expect((await create(cookie, "Gym")).status).toBe(201);
  });

  it("deletes permanently only without history, or with explicit confirmation", async () => {
    const { cookie, userId } = await signUpUser();
    const { getDb } = await import("@/lib/db/client");
    const plain = await create(cookie, "Plain");
    expect((await api("DELETE", `/fields/${plain.id}?mode=delete`, cookie)).status).toBe(204);

    const parent = await create(cookie, "With history");
    const child = await create(cookie, "Child", { parentId: parent.id });
    const event = await getDb().activityEvent.create({
      data: { userId, localDate: new Date("2026-10-17"), occurredAt: new Date(), description: "x", fingerprint: crypto.randomUUID(), source: "manual" },
    });
    await getDb().scoreEntry.create({
      data: { userId, fieldId: child.id, activityEventId: event.id, localDate: new Date("2026-10-17"), completion: "complete", expectation: "none", difficultyApplied: 5, computedScore: 8.8, rulesVersion: "scoring-v1", status: "confirmed", reasoning: "r", evidence: ["e"], confidence: 1 },
    });
    expect((await api("DELETE", `/fields/${parent.id}?mode=delete`, cookie)).status).toBe(409);
    expect((await api("DELETE", `/fields/${parent.id}?mode=delete&confirmHistoryLoss=true`, cookie)).status).toBe(204);
    expect(await getDb().field.count({ where: { userId } })).toBe(0);
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(0);
  });

  it("reorders and re-parents, updates depths, and rejects cycles", async () => {
    const { cookie } = await signUpUser();
    const a = await create(cookie, "A");
    const b = await create(cookie, "B");
    const c = await create(cookie, "C", { parentId: b.id });
    const move = await api("POST", "/fields/reorder", cookie, { items: [{ id: b.id, parentId: a.id, sortOrder: 0 }] });
    expect(move.status).toBe(204);
    expect((await api("GET", `/fields/${b.id}`, cookie)).body?.data).toMatchObject({ parentId: a.id, depth: 1 });
    expect((await api("GET", `/fields/${c.id}`, cookie)).body?.data.depth).toBe(2);

    const cycle = await api("POST", "/fields/reorder", cookie, { items: [{ id: a.id, parentId: c.id, sortOrder: 0 }] });
    expect(cycle.status).toBe(400);
    expect(cycle.body?.error?.errors?.[0]?.code).toBe("CYCLE");
  });

  it("rejects cross-origin mutations", async () => {
    const { cookie } = await signUpUser();
    const res = await api("POST", "/fields", cookie, { name: "X" }, { origin: "http://evil.test" });
    expect(res.status).toBe(403);
  });
});
