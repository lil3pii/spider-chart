import { afterAll, describe, expect, it } from "vitest";
import { call } from "./api-helpers";
import { cleanupTestUsers, hasDatabase, signUpUser } from "./helpers";

// Fixed calendar days so the list query is deterministic.
const DAY = "2026-03-10";
const OTHER_DAY = "2026-03-11";

type Task = { id: string; localDate: string; title: string; done: boolean; completedAt: string | null; createdAt: string; updatedAt: string };

describe.skipIf(!hasDatabase)("daily tasks API", () => {
  afterAll(cleanupTestUsers);

  it("requires a session", async () => {
    const res = await call("GET", `/tasks?date=${DAY}`, "");
    expect(res.status).toBe(401);
  });

  it("adds a task to a day and lists it only on that day", async () => {
    const { cookie } = await signUpUser();
    const created = await call("POST", "/tasks", cookie, { localDate: DAY, title: "  Buy milk  " });
    expect(created.status).toBe(201);
    expect(created.body?.data).toMatchObject({ localDate: DAY, title: "Buy milk", done: false, completedAt: null });

    await call("POST", "/tasks", cookie, { localDate: OTHER_DAY, title: "Call the bank" });

    const list = await call("GET", `/tasks?date=${DAY}`, cookie);
    expect(list.status).toBe(200);
    expect(list.body?.data.date).toBe(DAY);
    expect((list.body?.data.items as unknown as Task[]).map((task) => task.title)).toEqual(["Buy milk"]);

    const other = await call("GET", `/tasks?date=${OTHER_DAY}`, cookie);
    expect((other.body?.data.items as unknown as Task[]).map((task) => task.title)).toEqual(["Call the bank"]);
  });

  it("keeps the order of creation even after a task is ticked", async () => {
    const { cookie } = await signUpUser();
    const first = await call("POST", "/tasks", cookie, { localDate: DAY, title: "First" });
    const second = await call("POST", "/tasks", cookie, { localDate: DAY, title: "Second" });
    await call("PATCH", `/tasks/${second.body?.data.id as string}`, cookie, { done: true });

    const list = await call("GET", `/tasks?date=${DAY}`, cookie);
    const items = list.body?.data.items as unknown as Task[];
    expect(items.map((task) => task.title)).toEqual(["First", "Second"]);
    expect(items[1]?.done).toBe(true);
    expect(first.status).toBe(201);
  });

  it("validates the request strictly", async () => {
    const { cookie } = await signUpUser();
    expect((await call("POST", "/tasks", cookie, { localDate: DAY, title: "   " })).status).toBe(400);
    expect((await call("POST", "/tasks", cookie, { localDate: "not-a-date", title: "x" })).status).toBe(400);
    expect((await call("POST", "/tasks", cookie, { localDate: DAY, title: "x", score: 5 })).status).toBe(400);
    expect((await call("GET", "/tasks", cookie)).status).toBe(400);
    expect((await call("GET", "/tasks?date=2026-03-99", cookie)).status).toBe(400);
  });

  it("ticks a task done and back, tracking completedAt, and renames it", async () => {
    const { cookie } = await signUpUser();
    const created = await call("POST", "/tasks", cookie, { localDate: DAY, title: "Stretch" });
    const id = created.body?.data.id as string;

    const done = await call("PATCH", `/tasks/${id}`, cookie, { done: true });
    expect(done.status).toBe(200);
    const doneTask = done.body?.data as unknown as Task;
    expect(doneTask.done).toBe(true);
    expect(doneTask.completedAt).not.toBeNull();

    // Sending the same value again must not move completedAt.
    const again = await call("PATCH", `/tasks/${id}`, cookie, { done: true });
    expect((again.body?.data as unknown as Task).completedAt).toBe(doneTask.completedAt);

    const undone = await call("PATCH", `/tasks/${id}`, cookie, { done: false });
    expect(undone.body?.data).toMatchObject({ done: false, completedAt: null });

    const renamed = await call("PATCH", `/tasks/${id}`, cookie, { title: "Stretch for 10 minutes" });
    expect(renamed.body?.data).toMatchObject({ title: "Stretch for 10 minutes", done: false });

    expect((await call("PATCH", `/tasks/${id}`, cookie, {})).status).toBe(400);
    expect((await call("PATCH", `/tasks/${id}`, cookie, { done: "yes" })).status).toBe(400);
  });

  it("deletes a task and never exposes another user's task", async () => {
    const a = await signUpUser();
    const b = await signUpUser();
    const created = await call("POST", "/tasks", a.cookie, { localDate: DAY, title: "Private" });
    const id = created.body?.data.id as string;

    expect((await call("GET", `/tasks?date=${DAY}`, b.cookie)).body?.data.items).toEqual([]);
    expect((await call("PATCH", `/tasks/${id}`, b.cookie, { done: true })).status).toBe(404);
    expect((await call("DELETE", `/tasks/${id}`, b.cookie)).status).toBe(404);
    expect((await call("PATCH", "/tasks/not-a-uuid", a.cookie, { done: true })).status).toBe(404);

    expect((await call("DELETE", `/tasks/${id}`, a.cookie)).status).toBe(204);
    expect((await call("GET", `/tasks?date=${DAY}`, a.cookie)).body?.data.items).toEqual([]);
  });
});
