import { afterAll, describe, expect, it } from "vitest";
import { call, createField, logActivity } from "./api-helpers";
import { cleanupTestUsers, hasDatabase, signUpUser } from "./helpers";

type Entry = { localDate: string; status: string };
type Point = { localDate: string; trendScore: number; dailyScore: number | null };
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!hasDatabase)("entries, trend, notes and field detail (REQ-SID-01, REQ-SID-02)", () => {
  afterAll(cleanupTestUsers);

  async function withHistory() {
    const user = await signUpUser();
    const field = await createField(user.cookie, "Study", { difficulty: 5 });
    for (const age of [20, 13, 12, 6, 0]) {
      await logActivity(user.cookie, { localDate: daysAgo(age), description: `Session ${age}`, items: [{ fieldId: field, completion: "complete" }] });
    }
    return { ...user, field };
  }

  it("lists entries newest first with pagination, and hides them from other users", async () => {
    const { cookie, field } = await withHistory();
    const page = await call("GET", `/fields/${field}/entries?limit=2`, cookie);
    expect(page.body?.data.total).toBe(5);
    expect((page.body?.data.items as unknown as Entry[]).map((e) => e.localDate)).toEqual([daysAgo(0), daysAgo(6)]);
    const other = await signUpUser();
    expect((await call("GET", `/fields/${field}/entries`, other.cookie)).status).toBe(404);
  });

  it("returns a daily trend with gaps as absent points", async () => {
    const { cookie, field } = await withHistory();
    const res = await call("GET", `/fields/${field}/trend?from=${daysAgo(30)}&to=${today()}&granularity=day`, cookie);
    const points = res.body?.data.points as unknown as Point[];
    expect(points.map((p) => p.localDate)).toEqual([daysAgo(20), daysAgo(13), daysAgo(12), daysAgo(6), daysAgo(0)]);
    expect(points.every((p) => p.dailyScore !== null && p.trendScore > 0)).toBe(true);
  });

  it("aggregates weekly and monthly and never invents zero points", async () => {
    const { cookie, field } = await withHistory();
    const weekly = await call("GET", `/fields/${field}/trend?from=${daysAgo(60)}&to=${today()}&granularity=week`, cookie);
    const points = weekly.body?.data.points as unknown as Point[];
    expect(points.length).toBeGreaterThanOrEqual(3);
    expect(points.length).toBeLessThanOrEqual(5);
    expect(points.every((p) => p.trendScore > 0)).toBe(true);
    const monthly = await call("GET", `/fields/${field}/trend?from=${daysAgo(60)}&to=${today()}&granularity=month`, cookie);
    expect((monthly.body?.data.points as unknown as Point[]).length).toBeLessThanOrEqual(3);
  });

  it("validates the trend range", async () => {
    const { cookie, field } = await withHistory();
    expect((await call("GET", `/fields/${field}/trend?from=2024-01-01&to=2026-01-01`, cookie)).status).toBe(400);
    expect((await call("GET", `/fields/${field}/trend?from=2026-02-01&to=2026-01-01`, cookie)).status).toBe(400);
    expect((await call("GET", `/fields/${field}/trend?from=bad&to=2026-01-01`, cookie)).status).toBe(400);
  });

  it("marks settings changes on the trend and exposes them through include=settingsHistory", async () => {
    const { cookie, field } = await withHistory();
    await call("PATCH", `/fields/${field}`, cookie, { difficulty: 8, goalText: "Two hours a day" });
    const trend = await call("GET", `/fields/${field}/trend?from=${daysAgo(30)}&to=${today()}`, cookie);
    const kinds = (trend.body?.data.settingsChanges as unknown as { kind: string }[]).map((c) => c.kind).sort();
    expect(kinds).toEqual(["difficulty", "goal"]);

    const detail = await call("GET", `/fields/${field}?include=settingsHistory`, cookie);
    const history = detail.body?.data.settingsHistory as unknown as { before: Record<string, unknown>; after: Record<string, unknown> }[];
    expect(history).toHaveLength(1);
    expect(history[0]?.before.difficulty).toBe(5);
    expect(history[0]?.after.difficulty).toBe(8);
    expect(detail.body?.data.children).toBeUndefined();
    expect((await call("GET", `/fields/${field}?include=secrets`, cookie)).status).toBe(400);
  });

  it("includes children on request", async () => {
    const { cookie } = await signUpUser();
    const parent = await createField(cookie, "Gym");
    await createField(cookie, "Back", { parentId: parent });
    const detail = await call("GET", `/fields/${parent}?include=children`, cookie);
    expect((detail.body?.data.children as unknown as { name: string }[]).map((c) => c.name)).toEqual(["Back"]);
  });

  it("supports the full notes lifecycle with isolation", async () => {
    const { cookie, field } = await withHistory();
    const created = await call("POST", `/fields/${field}/notes`, cookie, { localDate: daysAgo(1), body: "Felt focused" });
    expect(created.status).toBe(201);
    const noteId = created.body?.data.id as string;
    const list = await call("GET", `/fields/${field}/notes`, cookie);
    expect(list.body?.data.total).toBe(1);
    const edited = await call("PATCH", `/notes/${noteId}`, cookie, { body: "Felt very focused" });
    expect(edited.body?.data.body).toBe("Felt very focused");

    const other = await signUpUser();
    expect((await call("PATCH", `/notes/${noteId}`, other.cookie, { body: "hack" })).status).toBe(404);
    expect((await call("DELETE", `/notes/${noteId}`, other.cookie)).status).toBe(404);
    expect((await call("POST", `/fields/${field}/notes`, other.cookie, { localDate: daysAgo(1), body: "x" })).status).toBe(404);

    expect((await call("DELETE", `/notes/${noteId}`, cookie)).status).toBe(204);
    expect((await call("GET", `/fields/${field}/notes`, cookie)).body?.data.total).toBe(0);
    expect((await call("POST", `/fields/${field}/notes`, cookie, { localDate: daysAgo(1), body: "" })).status).toBe(400);
  });
});
