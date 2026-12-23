// REQ-CHAT-02, REQ-SCR-01, REQ-SCR-08, REQ-ERR-01, REQ-DB-02: confirming AI proposals records real scores, atomically.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { call, createField, type Json } from "./api-helpers";
import { chat, confirm, data, fake, installFake, proposal, ready, turn } from "./ai-fixtures";
import { cleanupIntegrationData, hasDatabase, signUpUser } from "./helpers";
import { setAdapterOverride } from "@/lib/ai/adapters/registry";
import { rateLimiter } from "@/lib/http/rate-limit";

// Fault injection: the real snapshot rebuild runs, except when a test asks the next call to fail.
const injected = vi.hoisted(() => ({ failNext: false }));
vi.mock("@/lib/services/snapshots", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services/snapshots")>();
  return {
    ...actual,
    rebuildFieldSnapshotsIn: async (...args: Parameters<typeof actual.rebuildFieldSnapshotsIn>) => {
      if (injected.failNext) {
        injected.failNext = false;
        throw new Error("injected failure");
      }
      return actual.rebuildFieldSnapshotsIn(...args);
    },
  };
});

type Confirmed = Json & { entries: { id: string; fieldId: string; computedScore: number | null; status: string; difficultyApplied: number; supersedesId: string | null }[]; affectedFieldIds: string[]; skipped: { proposalId: string; reason: string }[] };
const body = (res: Awaited<ReturnType<typeof confirm>>) => res.body?.data as unknown as Confirmed;

describe.skipIf(!hasDatabase)("confirming AI proposals", () => {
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

  async function scenario() {
    const user = await signUpUser();
    const study = await createField(user.cookie, "Study", { difficulty: 7 });
    const reading = await createField(user.cookie, "Reading", { difficulty: 5 });
    await ready(user.cookie);
    const sent = await chat(user.cookie, turn({ proposedScores: [proposal(study, "complete"), proposal(reading, "partial", { partialRatio: 0.5 })] }), "Studied and read a bit");
    return { ...user, study, reading, sent };
  }

  it("records accepted proposals with the app's own scores, an activity linked to the message, and fresh snapshots", async () => {
    const { cookie, userId, study, sent } = await scenario();
    const [a, b] = sent.proposals as [(typeof sent.proposals)[number], (typeof sent.proposals)[number]];
    const res = await confirm(cookie, sent.turnId, [a.proposalId, b.proposalId]);
    expect(res.status).toBe(200);
    const out = body(res);
    expect(out.entries).toHaveLength(2);
    expect(out.skipped).toEqual([]);
    const byField = Object.fromEntries(out.entries.map((e) => [e.fieldId, e]));
    expect(byField[study]?.computedScore).toBeCloseTo(9.3333, 3);
    expect(out.entries.every((e) => e.status === "confirmed")).toBe(true);

    const { getDb } = await import("@/lib/db/client");
    const event = await getDb().activityEvent.findFirstOrThrow({ where: { userId } });
    expect(event).toMatchObject({ source: "ai", status: "confirmed", messageId: sent.messageId, description: "The session" });
    expect(await getDb().dailySnapshot.count({ where: { userId } })).toBe(2);

    const radar = await call("GET", "/chart/radar", cookie);
    const axis = (radar.body?.data.axes as { fieldId: string; rollupScore: number }[]).find((x) => x.fieldId === study);
    expect(axis?.rollupScore).toBeCloseTo(5.8667, 3); // scoring-v2 settling: one 9.3333 day reads 5.8667

    const list = await call("GET", `/conversations/${sent.conversationId}/messages`, cookie);
    const userMessage = (list.body?.data.items as { role: string; turn: { proposals: { decision: string }[] } }[]).find((m) => m.role === "user");
    expect(userMessage?.turn.proposals.map((p) => p.decision)).toEqual(["accepted", "accepted"]);
    expect(await getDb().auditEvent.count({ where: { actorId: userId, action: "turn.confirmed" } })).toBe(1);
  });

  it("rejecting records nothing, and a decided proposal can never be decided again", async () => {
    const { cookie, userId, sent } = await scenario();
    const [a, b] = sent.proposals as [(typeof sent.proposals)[number], (typeof sent.proposals)[number]];
    const rejected = await confirm(cookie, sent.turnId, [], [a.proposalId]);
    expect(rejected.status).toBe(200);
    expect(body(rejected).entries).toHaveLength(0);
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(0);

    for (const attempt of [confirm(cookie, sent.turnId, [a.proposalId]), confirm(cookie, sent.turnId, [], [a.proposalId])]) {
      const res = await attempt;
      expect(res.status).toBe(409);
      expect(res.body?.error?.errors?.[0]?.code).toBe("ALREADY_DECIDED");
    }
    const mixed = await confirm(cookie, sent.turnId, [b.proposalId]);
    expect(body(mixed).entries).toHaveLength(1);
  });

  it("validates decisions and isolates users", async () => {
    const { cookie, sent } = await scenario();
    const other = await signUpUser();
    const a = sent.proposals[0]!.proposalId;
    expect((await confirm(cookie, sent.turnId, [])).status).toBe(400);
    expect((await confirm(cookie, sent.turnId, [a], [a])).status).toBe(400);
    const unknown = await confirm(cookie, sent.turnId, [crypto.randomUUID()]);
    expect(unknown.status).toBe(400);
    expect(unknown.body?.error?.errors?.[0]?.code).toBe("NOT_FOUND");
    expect((await confirm(other.cookie, sent.turnId, [a])).status).toBe(404);
    expect((await call("POST", `/ai-turns/${sent.turnId}/confirm`, cookie, { acceptedProposalIds: [a], rejectedProposalIds: [] })).status).toBe(400); // no Idempotency-Key
    expect((await confirm(cookie, "not-a-uuid", [a])).status).toBe(404);
  });

  it("replays safely with the same Idempotency-Key and conflicts on a different request", async () => {
    const { cookie, userId, sent } = await scenario();
    const a = sent.proposals[0]!.proposalId;
    const key = crypto.randomUUID();
    const first = await confirm(cookie, sent.turnId, [a], [], key);
    const second = await confirm(cookie, sent.turnId, [a], [], key);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(second.headers.get("idempotent-replayed")).toBe("true");
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(1);
    const conflict = await confirm(cookie, sent.turnId, [], [sent.proposals[1]!.proposalId], key);
    expect(conflict.status).toBe(409);
    expect(conflict.body?.error?.type).toBe("idempotency-conflict");
  });

  it("serializes simultaneous confirmations: exactly one wins and nothing is recorded twice", async () => {
    const { cookie, userId, sent } = await scenario();
    const a = sent.proposals[0]!.proposalId;
    const results = await Promise.all([confirm(cookie, sent.turnId, [a]), confirm(cookie, sent.turnId, [a])]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(1);
    expect(await getDb().activityEvent.count({ where: { userId } })).toBe(1);
  });

  it("scores with the field's CURRENT difficulty, not the one at proposal time", async () => {
    const { cookie, study, sent } = await scenario();
    const a = sent.proposals.find((p) => p.fieldId === study)!;
    expect(a.previewScore).toBeCloseTo(9.3333, 3);
    await call("PATCH", `/fields/${study}`, cookie, { difficulty: 3 });
    const out = body(await confirm(cookie, sent.turnId, [a.proposalId]));
    expect(out.entries[0]?.difficultyApplied).toBe(3);
    expect(out.entries[0]?.computedScore).toBeCloseTo(8.4444, 3); // 10 * (0.8 + 0.2 * 2/9)
  });

  it("re-checks the schedule at confirm time: an archived field is skipped, a stated miss still counts", async () => {
    const { cookie, userId } = await signUpUser();
    const gym = await createField(cookie, "Gym", { schedule: { weekly: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, kind: "expected" })), sessionPlans: [] } });
    const reading = await createField(cookie, "Reading");
    await ready(cookie);
    const sent = await chat(cookie, turn({ proposedScores: [proposal(gym, "missed", { excuseCategory: "fatigue" }), proposal(reading, "complete")] }));
    expect(sent.proposals).toHaveLength(2);
    await call("PATCH", `/fields/${gym}`, cookie, { schedule: null }); // nothing expected any more
    await call("DELETE", `/fields/${reading}?mode=archive`, cookie);
    const res = await confirm(cookie, sent.turnId, sent.proposals.map((p) => p.proposalId));
    const out = body(res);
    // The user pressed Accept, so the miss is their own statement and counts even without a schedule.
    expect(out.entries).toHaveLength(1);
    expect(out.entries[0]).toMatchObject({ fieldId: gym, completion: "missed", computedScore: 0 });
    expect(out.skipped.map((s) => s.reason)).toEqual(["field_unavailable"]);
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(1);
    const again = await confirm(cookie, sent.turnId, [sent.proposals[0]!.proposalId]);
    expect(again.status).toBe(409); // decided proposals can never be decided again
  });

  it("is atomic: a failure in the middle writes nothing, and the same decision can be retried (fault injection)", async () => {
    const { cookie, userId, sent } = await scenario();
    const ids = sent.proposals.map((p) => p.proposalId);
    injected.failNext = true; // the failure happens after the entries were written, inside the transaction
    const failed = await confirm(cookie, sent.turnId, ids);
    expect(failed.status).toBe(500);
    expect(injected.failNext).toBe(false); // the injected failure really fired

    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().activityEvent.count({ where: { userId } })).toBe(0);
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(0);
    expect(await getDb().dailySnapshot.count({ where: { userId } })).toBe(0);
    expect(await getDb().auditEvent.count({ where: { actorId: userId, action: "turn.confirmed" } })).toBe(0);
    const stored = await getDb().aiTurn.findUniqueOrThrow({ where: { id: sent.turnId } });
    expect(JSON.stringify(stored.result)).not.toContain('"decision":"accepted"');
    const list = await call("GET", `/conversations/${sent.conversationId}/messages`, cookie);
    const userMessage = (list.body?.data.items as { role: string; turn: { proposals: { decision: string }[] } }[]).find((m) => m.role === "user");
    expect(userMessage?.turn.proposals.every((p) => p.decision === "pending")).toBe(true);

    const retried = await confirm(cookie, sent.turnId, ids);
    expect(retried.status).toBe(200);
    expect(body(retried).entries).toHaveLength(2);
  });

  it("merges a re-reported activity: the old entry is superseded and the new one counts", async () => {
    const { cookie, userId } = await signUpUser();
    const study = await createField(cookie, "Study", { difficulty: 5 });
    await ready(cookie);
    const first = await chat(cookie, turn({ proposedScores: [proposal(study, "partial", { partialRatio: 0.5 })] }), "Studied a bit");
    await confirm(cookie, first.turnId, [first.proposals[0]!.proposalId]);
    const second = await chat(cookie, turn({ proposedScores: [proposal(study, "complete")] }), "Actually I finished the whole session");
    const res = await confirm(cookie, second.turnId, [second.proposals[0]!.proposalId]);
    expect(body(res).entries[0]?.supersedesId).not.toBeNull();
    const { getDb } = await import("@/lib/db/client");
    const rows = await getDb().scoreEntry.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.status)).toEqual(["superseded", "confirmed"]);
    expect(await getDb().activityEvent.count({ where: { userId } })).toBe(1);
    const snapshot = await getDb().dailySnapshot.findFirstOrThrow({ where: { userId } });
    // scoring-v2: one 8.8889 day settles at 5 + (3.8889 / 5) * 5 * (1 / 5) = 5.7778.
    expect(snapshot.trendScore).toBeCloseTo(5.7778, 3);
  });

  it("refuses to confirm an analysis whose output was invalid", async () => {
    const { cookie } = await signUpUser();
    await createField(cookie, "Study");
    await ready(cookie);
    fake.replies.push("nope", "still nope");
    const res = await call("POST", "/chat/messages", cookie, { clientMessageId: crypto.randomUUID(), conversationId: null, content: "hello" });
    const turnId = ((res.body?.data as Json).turn as Json).id as string;
    const attempt = await confirm(cookie, turnId, [crypto.randomUUID()]);
    expect(attempt.status).toBe(409);
  });

  it("keeps the recorded scores when the conversation is deleted", async () => {
    const { cookie, userId, sent } = await scenario();
    await confirm(cookie, sent.turnId, sent.proposals.map((p) => p.proposalId));
    expect((await call("DELETE", `/conversations/${sent.conversationId}`, cookie)).status).toBe(204);
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().scoreEntry.count({ where: { userId } })).toBe(2);
    expect(data(await call("GET", "/fields", cookie)).total).toBe(2);
  });
});
