import { afterAll, describe, expect, it } from "vitest";
import { call, createField, logActivity, newKey } from "./api-helpers";
import { cleanupTestUsers, hasDatabase, signUpUser } from "./helpers";

// Fixed past days with known weekdays: 2026-01-05 is a Monday, 2026-01-07 a Wednesday.
const MONDAY = "2026-01-05";
const WEDNESDAY = "2026-01-07";
const schedule = { weekly: [{ weekday: 1, kind: "expected" }, { weekday: 3, kind: "rest" }], sessionPlans: [] };

describe.skipIf(!hasDatabase)("manual activity logging (REQ-SCR-05..07, REQ-CHAT-03)", () => {
  afterAll(cleanupTestUsers);

  it("requires an Idempotency-Key", async () => {
    const { cookie } = await signUpUser();
    const field = await createField(cookie, "Study");
    const res = await call("POST", "/activities", cookie, { localDate: MONDAY, description: "Studied", items: [{ fieldId: field, completion: "complete" }] });
    expect(res.status).toBe(400);
    expect(res.body?.error?.errors?.[0]?.field).toBe("Idempotency-Key");
  });

  it("records a completed activity with the backend-computed score, and the radar reflects it", async () => {
    const { cookie, userId } = await signUpUser();
    const field = await createField(cookie, "Study", { difficulty: 5 });
    const res = await logActivity(cookie, { localDate: MONDAY, description: "Studied maths", items: [{ fieldId: field, completion: "complete" }] });
    expect(res.status).toBe(201);
    const entry = (res.body?.data.entries as { computedScore: number; status: string; expectation: string }[])[0];
    expect(entry?.computedScore).toBeCloseTo(8.8889, 3);
    expect(entry?.status).toBe("confirmed");
    expect(entry?.expectation).toBe("none");

    const { getRadar } = await import("@/lib/services/radar");
    const radar = await getRadar(userId, { date: MONDAY });
    expect(radar.axes[0]?.rollupScore).toBeCloseTo(8.8889, 3);
  });

  it("replays safely: same key and body returns the stored response, a different body conflicts", async () => {
    const { cookie, userId } = await signUpUser();
    const field = await createField(cookie, "Study");
    const key = newKey();
    const body = { localDate: MONDAY, description: "Studied", items: [{ fieldId: field, completion: "complete" }] };
    const first = await logActivity(cookie, body, key);
    const second = await logActivity(cookie, body, key);
    expect(second.status).toBe(first.status);
    expect(second.body).toEqual(first.body);
    expect(second.headers.get("idempotent-replayed")).toBe("true");
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(1);

    const conflict = await logActivity(cookie, { ...body, description: "Something else" }, key);
    expect(conflict.status).toBe(409);
    expect(conflict.body?.error?.type).toBe("idempotency-conflict");
  });

  it("does not count a miss when nothing was expected, and rejects a request where everything is skipped", async () => {
    const { cookie } = await signUpUser();
    const field = await createField(cookie, "Reading");
    const res = await logActivity(cookie, { localDate: MONDAY, description: "Did not read", items: [{ fieldId: field, completion: "missed" }] });
    expect(res.status).toBe(400);
    expect(res.body?.error?.errors?.[0]?.code).toBe("NO_EXPECTATION");

    const other = await createField(cookie, "Walking");
    const mixed = await logActivity(cookie, { localDate: MONDAY, description: "Walked, skipped reading", items: [{ fieldId: field, completion: "missed" }, { fieldId: other, completion: "complete" }] });
    expect(mixed.status).toBe(201);
    expect(mixed.body?.data.skipped).toEqual([{ fieldId: field, reason: "no_expectation" }]);
  });

  it("counts a scheduled miss as zero, but never a rest-day miss", async () => {
    const { cookie } = await signUpUser();
    const gym = await createField(cookie, "Gym", { schedule });
    const miss = await logActivity(cookie, { localDate: MONDAY, description: "Skipped gym", items: [{ fieldId: gym, completion: "missed", excuseCategory: "fatigue" }] });
    expect(miss.status).toBe(201);
    const entry = (miss.body?.data.entries as { computedScore: number; completion: string; expectation: string; excuseCategory: string }[])[0];
    expect(entry).toMatchObject({ computedScore: 0, completion: "missed", expectation: "scheduled", excuseCategory: "fatigue" });

    const rest = await logActivity(cookie, { localDate: WEDNESDAY, description: "Rested", items: [{ fieldId: gym, completion: "missed" }] });
    expect(rest.status).toBe(400);
    expect(rest.body?.error?.errors?.[0]?.code).toBe("PLANNED_REST");
  });

  it("excuses a scheduled miss for illness (no score, not in the trend) but not for fatigue", async () => {
    const { cookie, userId } = await signUpUser();
    const gym = await createField(cookie, "Gym", { schedule });
    const res = await logActivity(cookie, { localDate: MONDAY, description: "Sick", items: [{ fieldId: gym, completion: "missed", excuseCategory: "illness" }] });
    const entry = (res.body?.data.entries as { computedScore: number | null; status: string; completion: string }[])[0];
    expect(entry).toMatchObject({ computedScore: null, status: "excused", completion: "excused" });
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().dailySnapshot.count({ where: { userId } })).toBe(0);

    const bad = await logActivity(cookie, { localDate: MONDAY, description: "Tired", items: [{ fieldId: gym, completion: "excused", excuseCategory: "fatigue" }] });
    expect(bad.status).toBe(400);
    expect(bad.body?.error?.errors?.[0]?.code).toBe("NOT_EXCUSABLE");
  });

  it("derives a subfield's expectation from the parent's session plan", async () => {
    const { cookie } = await signUpUser();
    const gym = await createField(cookie, "Gym");
    const back = await createField(cookie, "Back", { parentId: gym });
    const biceps = await createField(cookie, "Biceps", { parentId: gym });
    await call("PATCH", `/fields/${gym}`, cookie, { schedule: { weekly: [{ weekday: 1, kind: "expected", sessionPlan: "pull" }], sessionPlans: [{ name: "pull", fieldIds: [back] }] } });
    const res = await logActivity(cookie, { localDate: MONDAY, description: "Pull day, tired", items: [{ fieldId: back, completion: "missed", excuseCategory: "fatigue" }, { fieldId: biceps, completion: "missed" }] });
    expect(res.status).toBe(201);
    expect((res.body?.data.entries as { fieldId: string; computedScore: number }[]).map((e) => [e.fieldId, e.computedScore])).toEqual([[back, 0]]);
    expect(res.body?.data.skipped).toEqual([{ fieldId: biceps, reason: "no_expectation" }]);
  });

  it("merges a re-report of the same activity: the old entry is superseded and the day uses the new one", async () => {
    const { cookie, userId } = await signUpUser();
    const field = await createField(cookie, "Study", { difficulty: 5 });
    await logActivity(cookie, { localDate: MONDAY, description: "Studied", items: [{ fieldId: field, completion: "partial", partialRatio: 0.5 }] });
    await logActivity(cookie, { localDate: MONDAY, description: "  studied ", items: [{ fieldId: field, completion: "complete" }] });
    const { getDb } = await import("@/lib/db/client");
    const entries = await getDb().scoreEntry.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    expect(entries.map((e) => e.status)).toEqual(["superseded", "confirmed"]);
    expect(entries[1]?.supersedesId).toBe(entries[0]?.id);
    expect(await getDb().activityEvent.count({ where: { userId } })).toBe(1);
    const snapshot = await getDb().dailySnapshot.findFirst({ where: { userId, fieldId: field } });
    expect(snapshot?.trendScore).toBeCloseTo(8.8889, 3);
  });

  it("rejects future days, duplicate fields and fields of other users", async () => {
    const a = await signUpUser();
    const b = await signUpUser();
    const mine = await createField(a.cookie, "Mine");
    const theirs = await createField(b.cookie, "Theirs");
    const future = await logActivity(a.cookie, { localDate: "2099-01-01", description: "Time travel", items: [{ fieldId: mine, completion: "complete" }] });
    expect(future.body?.error?.errors?.[0]?.code).toBe("FUTURE_DATE");
    const dup = await logActivity(a.cookie, { localDate: MONDAY, description: "Twice", items: [{ fieldId: mine, completion: "complete" }, { fieldId: mine, completion: "complete" }] });
    expect(dup.body?.error?.errors?.[0]?.code).toBe("DUPLICATE");
    const foreign = await logActivity(a.cookie, { localDate: MONDAY, description: "Not mine", items: [{ fieldId: theirs, completion: "complete" }] });
    expect(foreign.status).toBe(400);
    expect(foreign.body?.error?.errors?.[0]?.code).toBe("NOT_FOUND");
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().scoreEntry.count({ where: { userId: b.userId } })).toBe(0);
  });
});
