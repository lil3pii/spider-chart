import { describe, expect, it } from "vitest";
import type { AIProviderAdapter, AdapterChatRequest, AdapterChatResult } from "@/contracts/providers";
import { AdapterError } from "@/lib/ai/errors";
import { runTurn, type CallRecord } from "@/lib/ai/orchestrator";

const FIELD = crypto.randomUUID();
const valid = (over: Record<string, unknown> = {}) => JSON.stringify({
  schemaVersion: "ai-turn.v1", reply: "Done.", detectedActivities: [], affectedFieldIds: [], subfieldEvents: [], proposedScores: [],
  missingInformation: [], requiresConfirmation: true, notesSuggestions: [], memoryCandidates: [], warnings: [], ...over,
});

type Reply = string | AdapterError;
function fake(replies: Reply[]) {
  const requests: AdapterChatRequest[] = [];
  const adapter: AIProviderAdapter = {
    id: "openrouter",
    async validateConnection() {},
    async listModels() { return []; },
    async sendChat(request): Promise<AdapterChatResult> {
      requests.push(request);
      const next = replies.shift();
      if (next === undefined) throw new Error("no reply queued");
      if (next instanceof AdapterError) throw next;
      return { text: next, usage: { inputTokens: 10, outputTokens: 5, costUsd: null }, durationMs: 7, providerRequestId: null };
    },
  };
  return { adapter, requests };
}
const deps = (adapter: AIProviderAdapter) => ({ adapter, apiKey: "k", modelId: "m", timeoutMs: 1000 });
const messages = [{ role: "system" as const, content: "s" }, { role: "user" as const, content: "u" }];

async function run(replies: Reply[]) {
  const f = fake(replies);
  const records: CallRecord[] = [];
  const outcome = await runTurn(deps(f.adapter), messages, (r) => records.push(r));
  return { ...f, records, outcome };
}

describe("turn orchestration (REQ-AIC-02, REQ-AIC-03)", () => {
  it("accepts a valid reply with a single request", async () => {
    const { outcome, requests, records } = await run([valid()]);
    expect(outcome.status).toBe("valid");
    expect(outcome.repairCount).toBe(0);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.responseFormat).toBe("json");
    expect(records.map((r) => r.operation)).toEqual(["conversation"]);
  });
  it("accepts JSON wrapped in a Markdown fence", async () => {
    expect((await run(["```json\n" + valid() + "\n```"])).outcome.status).toBe("valid");
  });
  it("makes exactly one repair request and tells the model what was wrong", async () => {
    const { outcome, requests, records } = await run(["not json at all", valid({ reply: "Fixed." })]);
    expect(outcome.status).toBe("repaired");
    expect(outcome.turn?.reply).toBe("Fixed.");
    expect(requests).toHaveLength(2);
    const repair = requests[1]?.messages ?? [];
    expect(repair.slice(0, 2)).toEqual(messages);
    expect(repair[2]).toEqual({ role: "assistant", content: "not json at all" });
    expect(repair[3]?.role).toBe("user");
    expect(repair[3]?.content).toContain("rejected by the validator");
    expect(records.map((r) => r.operation)).toEqual(["conversation", "repair"]);
    expect(records.every((r) => r.success)).toBe(true);
  });
  it("gives up after one repair: invalid, never a third request", async () => {
    const { outcome, requests } = await run(["nope", "still nope", valid()]);
    expect(outcome.status).toBe("invalid");
    expect(outcome.turn).toBeNull();
    expect(outcome.repairCount).toBe(1);
    expect(outcome.issues.length).toBeGreaterThan(0);
    expect(requests).toHaveLength(2);
  });
  it("rejects a numeric score smuggled into a proposal, and unknown keys", async () => {
    const proposal = { fieldId: FIELD, activityKey: "gym", completion: "complete", evidence: ["x"], reasoning: "r", confidence: 0.9 };
    const smuggled = await run([valid({ proposedScores: [{ ...proposal, score: 10 }] }), valid({ proposedScores: [{ ...proposal, score: 10 }] })]);
    expect(smuggled.outcome.status).toBe("invalid");
    const extra = await run([valid({ deleteEverything: true }), valid()]);
    expect(extra.outcome.status).toBe("repaired");
  });
  it("rejects out-of-range or malformed values", async () => {
    const proposal = { fieldId: FIELD, activityKey: "gym", completion: "partial", partialRatio: 0.6, evidence: ["x"], reasoning: "r", confidence: 0.9 };
    expect((await run([valid({ proposedScores: [proposal] }), valid()])).outcome.status).toBe("repaired");
    expect((await run([valid({ schemaVersion: "ai-turn.v9" }), valid()])).outcome.status).toBe("repaired");
  });
  it("reports every call, including a failed first call, and rethrows it", async () => {
    const f = fake([new AdapterError("timeout", true)]);
    const records: CallRecord[] = [];
    await expect(runTurn(deps(f.adapter), messages, (r) => records.push(r))).rejects.toBeInstanceOf(AdapterError);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ operation: "conversation", success: false, errorCode: "timeout", result: null });
  });
  it("treats a failing repair call as invalid instead of throwing", async () => {
    const { outcome, records } = await run(["bad", new AdapterError("rate_limited", true)]);
    expect(outcome.status).toBe("invalid");
    expect(records.map((r) => [r.operation, r.success])).toEqual([["conversation", true], ["repair", false]]);
  });
  it("carries usage of each call for the usage records", async () => {
    const { records } = await run(["bad", valid()]);
    expect(records[0]?.result?.usage).toEqual({ inputTokens: 10, outputTokens: 5, costUsd: null });
  });
});
