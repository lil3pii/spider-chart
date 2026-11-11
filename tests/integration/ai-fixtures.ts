// Shared fake provider and helpers for the confirmation tests. The fake records every request and replays queued replies.
import { call, type ApiResponse, type Json } from "./api-helpers";
import type { AIProviderAdapter, AdapterChatRequest, NormalizedModel } from "@/contracts/providers";
import { sendMessageResponseSchema } from "@/contracts/chat";
import { setAdapterOverride } from "@/lib/ai/adapters/registry";

export const newKey = () => `sk-or-v1-CANARY${crypto.randomUUID().replaceAll("-", "")}`;
const MODEL: NormalizedModel = { provider: "openrouter", modelId: "vendor/paid-b", displayName: "Beta", enabled: true, structuredOutput: "unknown", isFree: false, maxContext: 128000, fetchedAt: null };

export const fake = { calls: [] as AdapterChatRequest[], replies: [] as string[] };

export function installFake(): void {
  fake.calls = [];
  fake.replies = [];
  const adapter: AIProviderAdapter = {
    id: "openrouter",
    async validateConnection() {},
    async listModels() { return [MODEL]; },
    async sendChat(request) {
      fake.calls.push(request);
      const next = fake.replies.shift();
      if (next === undefined) throw new Error("no reply queued");
      return { text: next, usage: { inputTokens: 10, outputTokens: 5, costUsd: null }, durationMs: 5, providerRequestId: null };
    },
  };
  setAdapterOverride("openrouter", adapter);
}

export const turn = (over: Record<string, unknown> = {}) => JSON.stringify({
  schemaVersion: "ai-turn.v1", reply: "Got it.", detectedActivities: [{ key: "session", description: "The session" }], affectedFieldIds: [], subfieldEvents: [],
  proposedScores: [], missingInformation: [], requiresConfirmation: true, notesSuggestions: [], memoryCandidates: [], warnings: [], ...over,
});

export const proposal = (fieldId: string, completion: string, extra: Json = {}) =>
  ({ fieldId, activityKey: "session", completion, evidence: ["I did it"], reasoning: "said so", confidence: 0.9, ...extra });

export const data = (res: ApiResponse) => res.body?.data as Json & { items: Json[]; total: number };

export async function ready(cookie: string): Promise<void> {
  const id = data(await call("POST", "/providers/connections", cookie, { provider: "openrouter", label: "Main", apiKey: newKey() })).id as string;
  await call("POST", `/providers/connections/${id}/test`, cookie);
  await call("GET", `/providers/models?connectionId=${id}`, cookie);
  await call("PUT", "/providers/default", cookie, { connectionId: id, modelId: MODEL.modelId, contextBreadth: "current_conversation", acknowledgedSwitchNotice: true });
}

export type Proposal = { proposalId: string; fieldId: string; previewScore: number | null; decision: string; completion: string };
export type Sent = { turnId: string; proposals: Proposal[]; messageId: string; conversationId: string };

/** Sends a chat message that the fake answers with `reply`, and returns the analysis. */
export async function chat(cookie: string, reply: string, content = "I did it"): Promise<Sent> {
  fake.replies.push(reply);
  const res = await call("POST", "/chat/messages", cookie, { clientMessageId: crypto.randomUUID(), conversationId: null, content });
  if (res.status !== 201) throw new Error(`chat failed: ${res.status} ${JSON.stringify(res.body?.error)}`);
  // Parse with the real response contract: a shape drift now fails with a precise Zod error instead of relying on a cast.
  const parsed = sendMessageResponseSchema.parse(res.body?.data);
  if (!parsed.turn) throw new Error("chat response contained no analysis turn");
  return {
    turnId: parsed.turn.id,
    proposals: parsed.turn.proposals,
    messageId: parsed.message.id,
    conversationId: parsed.message.conversationId,
  };
}

export const confirm = (cookie: string, turnId: string, accepted: string[], rejected: string[] = [], key = crypto.randomUUID()) =>
  call("POST", `/ai-turns/${turnId}/confirm`, cookie, { acceptedProposalIds: accepted, rejectedProposalIds: rejected }, { "idempotency-key": key });