// REQ-SCR-08, REQ-DB-02: correct, reject, flag and trace recorded scores; trends stay correct; every score is reconstructible.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { call, createField, logActivity, type Json } from "./api-helpers";
import { chat, confirm, installFake, proposal, ready, turn } from "./ai-fixtures";
import { cleanupIntegrationData, hasDatabase, signUpUser } from "./helpers";
import { setAdapterOverride } from "@/lib/ai/adapters/registry";
import { rateLimiter } from "@/lib/http/rate-limit";
import { addDays, buildTrendSnapshots, scoreFromAssessment } from "@/lib/scoring";

type Entry = { id: string; status: string; completion: string; computedScore: number | null; supersedesId: string | null; reasoning: string; evidence: string[]; difficultyApplied: number };
const entry = (res: { body: { data: Json } | null }) => res.body?.data as unknown as Entry;
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => addDays(today(), -n);

describe.skipIf(!hasDatabase)("reviewing recorded scores", () => {
  beforeEach(async () => {
    installFake();
    rateLimiter.reset();
    const { getDb } = await import("@/lib/db/client");
    await getDb().modelCatalog.deleteMany({ where: { provider: "openrouter" } });
  });
  afterAll(async () => {
    setAdapterOverride("openrouter", null);
    await cleanupIntegrationData();
  });

  async function logged(cookie: string, fieldId: string, age = 0, completion: Json = { completion: "complete" }) {
    const res = await logActivity(cookie, { localDate: daysAgo(age), description: `Session ${age}`, items: [{ fieldId, ...completion }] });
    expect(res.status).toBe(201);
    return (res.body?.data.entries as unknown as Entry[])[0] as Entry;
  }
  const axisOf = async (cookie: string, fieldId: string) => ((await call("GET", "/chart/radar", cookie)).body?.data.axes as { fieldId: string; rollupScore: number | null }[]).find((a) => a.fieldId === fieldId);

  it("corrects a score by superseding it, with the new score computed by the app", async () => {
    const { cookie, userId } = await signUpUser();
    const study = await createField(cookie, "Study", { difficulty: 5 });
    const original = await logged(cookie, study);
    expect((await axisOf(cookie, study))?.rollupScore).toBeCloseTo(5.7778, 3);

    const res = await call("PATCH", `/scores/${original.id}`, cookie, { completion: "partial", partialRatio: 0.5, reason: "I only studied half the time" });
    expect(res.status).toBe(200);
    const corrected = entry(res);
    expect(corrected).toMatchObject({ status: "confirmed", completion: "partial", supersedesId: original.id, reasoning: "I only studied half the time", evidence: ["Corrected by the user"] });
    expect(corrected.computedScore).toBeCloseTo(4.4444, 3);

    const { getDb } = await import("@/lib/db/client");
    expect((await getDb().scoreEntry.findUniqueOrThrow({ where: { id: original.id } })).status).toBe("superseded");
    expect((await axisOf(cookie, study))?.rollupScore).toBeCloseTo(4.8889, 3);
    expect(await getDb().auditEvent.count({ where: { actorId: userId, action: "score.corrected" } })).toBe(1);
  });

  it("applies the usual rules to a correction", async () => {
    const { cookie } = await signUpUser();
    const study = await createField(cookie, "Study");
    const gym = await createField(cookie, "Gym", { schedule: { weekly: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, kind: "expected" })), sessionPlans: [] } });
    const a = await logged(cookie, study);
    const noExpectation = await call("PATCH", `/scores/${a.id}`, cookie, { completion: "missed", reason: "I did not study" });
    // A correction is the user's own statement: a stated miss counts even without a schedule.
    expect(noExpectation.status).toBe(200);
    expect(entry(noExpectation).computedScore).toBe(0);

    const b = await logged(cookie, gym);
    const tired = await call("PATCH", `/scores/${b.id}`, cookie, { completion: "excused", excuseCategory: "fatigue", reason: "tired" });
    expect(tired.status).toBe(400);
    expect(tired.body?.error?.errors?.[0]?.code).toBe("NOT_EXCUSABLE");
    const miss = await call("PATCH", `/scores/${b.id}`, cookie, { completion: "missed", excuseCategory: "fatigue", reason: "I skipped it, tired" });
    expect(entry(miss).computedScore).toBe(0);
    const sick = await call("PATCH", `/scores/${entry(miss).id}`, cookie, { completion: "missed", excuseCategory: "illness", reason: "I was ill" });
    expect(entry(sick)).toMatchObject({ status: "excused", completion: "excused", computedScore: null });
    expect((await call("PATCH", `/scores/${a.id}`, cookie, { completion: "complete" })).status).toBe(400); // reason required
    expect((await call("PATCH", `/scores/${a.id}`, cookie, { completion: "complete", reason: "x", score: 10 } as Json)).status).toBe(400);
  });

  it("cannot correct something that is no longer a live score", async () => {
    const { cookie } = await signUpUser();
    const study = await createField(cookie, "Study");
    const original = await logged(cookie, study);
    await call("PATCH", `/scores/${original.id}`, cookie, { completion: "partial", partialRatio: 0.25, reason: "less" });
    const again = await call("PATCH", `/scores/${original.id}`, cookie, { completion: "complete", reason: "more" });
    expect(again.status).toBe(409);
  });

  it("rejecting removes a score from the trend but keeps it in the history; the activity can be logged again", async () => {
    const { cookie, userId } = await signUpUser();
    const study = await createField(cookie, "Study");
    const e = await logged(cookie, study);
    const res = await call("POST", `/scores/${e.id}/reject`, cookie, { reason: "wrong day" });
    expect(entry(res).status).toBe("rejected");
    expect((await axisOf(cookie, study))?.rollupScore).toBeNull(); // no data, not zero
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(1);
    expect(await getDb().dailySnapshot.count({ where: { userId } })).toBe(0);
    expect((await call("POST", `/scores/${e.id}/reject`, cookie, {})).status).toBe(409);

    const again = await logged(cookie, study); // same description and day: a new live entry is allowed
    expect(again.status).toBe("confirmed");
    expect((await axisOf(cookie, study))?.rollupScore).toBeCloseTo(5.7778, 3);
  });

  it("a flagged score stops counting until it is corrected or rejected", async () => {
    const { cookie } = await signUpUser();
    const study = await createField(cookie, "Study");
    const e = await logged(cookie, study);
    expect(entry(await call("POST", `/scores/${e.id}/flag`, cookie, {})).status).toBe("flagged");
    expect((await axisOf(cookie, study))?.rollupScore).toBeNull();
    expect((await call("POST", `/scores/${e.id}/flag`, cookie, {})).status).toBe(409);
    const fixed = await call("PATCH", `/scores/${e.id}`, cookie, { completion: "complete", reason: "reviewed, it was right" });
    expect(entry(fixed).status).toBe("confirmed");
    expect((await axisOf(cookie, study))?.rollupScore).toBeCloseTo(5.7778, 3);
  });

  it("keeps the trend equal to a clean recomputation after corrections (path-dependent cap included)", async () => {
    const { cookie, userId } = await signUpUser();
    const study = await createField(cookie, "Study", { difficulty: 5 });
    const a = await logged(cookie, study, 6);
    const b = await logged(cookie, study, 3);
    await logged(cookie, study, 0);
    await call("PATCH", `/scores/${b.id}`, cookie, { completion: "partial", partialRatio: 0.25, reason: "barely" });
    await call("POST", `/scores/${a.id}/reject`, cookie, {});

    const { getDb } = await import("@/lib/db/client");
    const live = await getDb().scoreEntry.findMany({ where: { userId, status: "confirmed", computedScore: { not: null } } });
    const expected = buildTrendSnapshots(live.map((r) => ({ localDate: r.localDate.toISOString().slice(0, 10), score: r.computedScore as number })));
    const stored = await getDb().dailySnapshot.findMany({ where: { userId }, orderBy: { localDate: "asc" } });
    expect(stored).toHaveLength(expected.length);
    stored.forEach((row, i) => {
      expect(row.trendScore).toBeCloseTo(expected[i]!.trend, 9);
      expect(row.rawTrendScore).toBeCloseTo(expected[i]!.raw, 9);
    });
  });

  it("isolates users on every review route", async () => {
    const a = await signUpUser();
    const b = await signUpUser();
    const study = await createField(a.cookie, "Study");
    const e = await logged(a.cookie, study);
    expect((await call("PATCH", `/scores/${e.id}`, b.cookie, { completion: "partial", partialRatio: 0.5, reason: "x" })).status).toBe(404);
    expect((await call("POST", `/scores/${e.id}/reject`, b.cookie, {})).status).toBe(404);
    expect((await call("POST", `/scores/${e.id}/flag`, b.cookie, {})).status).toBe(404);
    expect((await call("GET", `/scores/${e.id}/trace`, b.cookie)).status).toBe(404);
    expect((await call("GET", `/scores/not-a-uuid/trace`, a.cookie)).status).toBe(404);
  });

  it("traces an AI-recorded score back to the message and proves it can be recomputed (REQ-DB-02)", async () => {
    const { cookie } = await signUpUser();
    const study = await createField(cookie, "Study", { difficulty: 7 });
    await ready(cookie);
    const sent = await chat(cookie, turn({ proposedScores: [proposal(study, "partial", { partialRatio: 0.75 })] }), "I studied most of the planned hours");
    const confirmed = await confirm(cookie, sent.turnId, [sent.proposals[0]!.proposalId]);
    const id = ((confirmed.body?.data.entries as unknown as Entry[])[0] as Entry).id;

    const trace = (await call("GET", `/scores/${id}/trace`, cookie)).body?.data as unknown as { entry: Entry; recomputedScore: number; scoreMatches: boolean; activity: { source: string; description: string }; message: { content: string } | null; supersedes: string[] };
    expect(trace.scoreMatches).toBe(true);
    expect(trace.recomputedScore).toBeCloseTo(7, 3); // 10 * 0.9333 * 0.75
    expect(trace.activity).toMatchObject({ source: "ai", description: "The session" });
    expect(trace.message?.content).toBe("I studied most of the planned hours");
    expect(trace.supersedes).toEqual([]);

    const fixed = await call("PATCH", `/scores/${id}`, cookie, { completion: "complete", reason: "it was the full session" });
    const chain = (await call("GET", `/scores/${entry(fixed).id}/trace`, cookie)).body?.data as unknown as { supersedes: string[]; message: unknown };
    expect(chain.supersedes).toEqual([id]);
    expect(chain.message).not.toBeNull(); // the link to the original message survives the correction
  });

  it("every stored score can be rebuilt from its own row (manual, AI and corrected)", async () => {
    const { cookie, userId } = await signUpUser();
    const study = await createField(cookie, "Study", { difficulty: 8 });
    const reading = await createField(cookie, "Reading", { difficulty: 2 });
    await ready(cookie);
    await logged(cookie, study, 2, { completion: "partial", partialRatio: 0.5 });
    const sent = await chat(cookie, turn({ proposedScores: [proposal(reading, "complete")] }));
    await confirm(cookie, sent.turnId, [sent.proposals[0]!.proposalId]);
    const manual = await logged(cookie, reading, 1);
    await call("PATCH", `/scores/${manual.id}`, cookie, { completion: "partial", partialRatio: 0.75, reason: "adjust" });
    await call("PATCH", `/fields/${study}`, cookie, { difficulty: 3 }); // later changes must not rewrite past scores

    const { getDb } = await import("@/lib/db/client");
    const rows = await getDb().scoreEntry.findMany({ where: { userId } });
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      const recomputed = scoreFromAssessment({ difficulty: row.difficultyApplied, completion: row.completion, partialRatio: row.partialRatio ?? undefined });
      if (recomputed === null) expect(row.computedScore).toBeNull();
      else expect(row.computedScore).toBeCloseTo(recomputed, 9);
      expect(row.rulesVersion).toBe("scoring-v2");
    }
  });
});
