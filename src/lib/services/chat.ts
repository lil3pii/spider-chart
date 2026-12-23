// The chat pipeline (docs/ARCHITECTURE.md section 5.3, steps 1-7). The model's output reaches the database only through
// schema validation, an ownership check of every id, and backend scoring code. Confirmation is Phase 7: until then
// proposals live in AiTurn.result and never create ScoreEntry rows.
import { AI_TURN_SCHEMA_VERSION } from "@/contracts/ai-turn";
import type { Paginated } from "@/contracts/common";
import type { conversationSchema, MessageWithTurn, SendMessageRequest, SendMessageResponse, TurnSummary } from "@/contracts/chat";
import { scheduleSchema } from "@/contracts/fields";
import type { Message as MessageRow, ProviderConnection, AiTurn as AiTurnRow, Prisma } from "@/generated/prisma/client";
import { getAdapterForConnection, isConnectionProviderUsable } from "@/lib/ai/adapters/registry";
import { AdapterError } from "@/lib/ai/errors";
import { buildContext, type ContextBreadth, type ContextEntry, type ContextField } from "@/lib/ai/context";
import { runTurn, type CallRecord, type TurnOutcome } from "@/lib/ai/orchestrator";
import { AI_PROMPT_VERSION, buildSystemPrompt } from "@/lib/ai/prompt";
import { buildProposals, type ProposalField } from "@/lib/ai/proposals";
import { getDb } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/errors";
import { deriveExpectation } from "@/lib/fields/expectation";
import { HttpError } from "@/lib/http/errors";
import { addDays } from "@/lib/scoring";
import { localDateInZone } from "@/lib/time";
import { getDecryptedKey } from "./connections";
import { adapterErrorToHttp } from "./provider-errors";
import { noteSuggestions, storedTurnSchema, type StoredTurn } from "./stored-turn";

/** Language-aware fallback when the analysis produced nothing recordable (invalid, not transport-failed). */
export function fallbackReplyFor(language: string): string {
  return language.toLowerCase().startsWith("fa")
    ? "\u0627\u06cc\u0646 \u0631\u0627 \u0628\u0647 \u0627\u0646\u062f\u0627\u0632\u0647\u0654 \u06a9\u0627\u0641\u06cc \u0646\u0641\u0647\u0645\u06cc\u062f\u0645 \u06a9\u0647 \u0686\u06cc\u0632\u06cc \u062b\u0628\u062a \u06a9\u0646\u0645. \u0644\u0637\u0641\u0627\u064b \u06a9\u0645\u06cc \u0648\u0627\u0636\u062d\u200c\u062a\u0631 \u0628\u0646\u0648\u06cc\u0633\u06cc\u062f."
    : "I could not understand that well enough to record anything. Please try rephrasing it.";
}
const HISTORY_MESSAGES = 12;
const HISTORY_CHARS = 6000;

function toMessageDto(row: MessageRow) {
  return { id: row.id, conversationId: row.conversationId, role: row.role, content: row.content, status: row.status, createdAt: row.createdAt.toISOString() };
}

function summaryOf(row: AiTurnRow): TurnSummary {
  const stored = storedTurnSchema.safeParse(row.result);
  return {
    id: row.id,
    validationStatus: row.validationStatus,
    proposals: stored.success ? stored.data.proposals : [],
    missingInformation: stored.success ? stored.data.missingInformation : [],
    warnings: stored.success ? stored.data.warnings : [],
    notesSuggestions: stored.success ? noteSuggestions(stored.data) : [],
    requiresConfirmation: true,
  };
}

// ---- Conversations -------------------------------------------------------------------------------------------------

export async function createConversation(userId: string, title?: string) {
  const row = await getDb().conversation.create({ data: { userId, title: title ?? null } });
  return { id: row.id, title: row.title, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

async function requireConversation(userId: string, id: string) {
  const row = await getDb().conversation.findFirst({ where: { id, userId } });
  if (!row) throw new HttpError("not-found", "Conversation not found");
  return row;
}

export async function listConversations(userId: string, query: { page: number; limit: number }): Promise<Paginated<typeof conversationSchema>> {
  const where = { userId };
  const [rows, total] = await Promise.all([
    getDb().conversation.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (query.page - 1) * query.limit, take: query.limit }),
    getDb().conversation.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({ id: r.id, title: r.title, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() })),
    total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit),
  };
}

/** Deletes the conversation and its messages. Activities and scores are never touched (ActivityEvent.messageId is set null). */
export async function deleteConversation(userId: string, id: string): Promise<void> {
  await requireConversation(userId, id);
  await getDb().conversation.deleteMany({ where: { id, userId } });
}

export async function listMessages(userId: string, conversationId: string, query: { page: number; limit: number }) {
  await requireConversation(userId, conversationId);
  const db = getDb();
  const where = { userId, conversationId };
  const [rows, total] = await Promise.all([
    db.message.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.limit, take: query.limit }),
    db.message.count({ where }),
  ]);
  const turns = await db.aiTurn.findMany({ where: { messageId: { in: rows.map((r) => r.id) } } });
  const byMessage = new Map(turns.map((t) => [t.messageId, summaryOf(t)]));
  const items: MessageWithTurn[] = rows.map((r) => ({ ...toMessageDto(r), turn: byMessage.get(r.id) ?? null }));
  return { items, total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) };
}

/** State for the home page: whether AI is configured, and the conversation shown (oldest message first). */
export async function getChatState(userId: string, preferredConversationId?: string | null) {
  const db = getDb();
  const connection = await db.providerConnection.findFirst({ where: { userId, isDefault: true } });
  const preferred = preferredConversationId
    ? await db.conversation.findFirst({ where: { userId, id: preferredConversationId } })
    : null;
  const conversation = preferred ?? (await db.conversation.findFirst({ where: { userId }, orderBy: { updatedAt: "desc" } }));
  const messages = conversation ? (await listMessages(userId, conversation.id, { page: 1, limit: 30 })).items.reverse() : [];
  return {
    ready: Boolean(connection && connection.defaultModelId && connection.status !== "invalid" && isConnectionProviderUsable(connection.provider, connection.baseUrl)),
    providerLabel: connection?.label ?? null,
    modelId: connection?.defaultModelId ?? null,
    conversationId: conversation?.id ?? null,
    messages,
  };
}

// ---- Sending a message ---------------------------------------------------------------------------------------------

async function replyOf(row: MessageRow, aiTurn: AiTurnRow | null): Promise<SendMessageResponse> {
  const stored = aiTurn ? storedTurnSchema.safeParse(aiTurn.result) : null;
  const replyId = stored?.success ? stored.data.replyMessageId : null;
  const reply = replyId ? await getDb().message.findFirst({ where: { id: replyId, userId: row.userId } }) : null;
  return { message: toMessageDto(row), reply: reply ? toMessageDto(reply) : null, turn: aiTurn ? summaryOf(aiTurn) : null, replayed: false };
}

function usageRows(userId: string, connection: ProviderConnection, modelId: string, calls: CallRecord[]): Prisma.ApiUsageRecordCreateManyInput[] {
  return calls.map((c) => {
    const cost = c.result?.usage.costUsd ?? null;
    return {
      userId, connectionId: connection.id, provider: connection.provider, modelId, operation: c.operation,
      inputTokens: c.result?.usage.inputTokens ?? null, outputTokens: c.result?.usage.outputTokens ?? null,
      success: c.success, errorClass: c.errorCode, durationMs: c.durationMs,
      cost, costBasis: cost !== null ? "actual" : "none", currency: cost !== null ? "USD" : null,
    };
  });
}

type StoredMessage = MessageRow & { aiTurn: AiTurnRow | null };

/** Creates the user's message; if a concurrent request with the same clientMessageId won the race, returns that one. */
async function createUserMessage(userId: string, conversationId: string, input: SendMessageRequest): Promise<StoredMessage> {
  const db = getDb();
  try {
    const created = await db.message.create({ data: { userId, conversationId, role: "user", content: input.content, clientMessageId: input.clientMessageId, status: "received" } });
    return { ...created, aiTurn: null };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const found = await db.message.findUnique({ where: { userId_clientMessageId: { userId, clientMessageId: input.clientMessageId } }, include: { aiTurn: true } });
    if (!found) throw error;
    return found;
  }
}

export async function sendMessage(userId: string, input: SendMessageRequest): Promise<{ status: 200 | 201; body: SendMessageResponse }> {
  const db = getDb();

  // 1. Idempotency: the same clientMessageId never creates a second message.
  const existing = await db.message.findUnique({ where: { userId_clientMessageId: { userId, clientMessageId: input.clientMessageId } }, include: { aiTurn: true } });
  if (existing) {
    if (existing.content !== input.content || (input.conversationId !== null && existing.conversationId !== input.conversationId)) {
      throw new HttpError("idempotency-conflict", "This clientMessageId was already used with a different message");
    }
    if (existing.status === "analyzed" && existing.aiTurn) return { status: 200, body: { ...(await replyOf(existing, existing.aiTurn)), replayed: true } };
    // received / analysis_failed: the message exists but was never analysed, so this request is a retry of the analysis.
  }

  // 2. Provider. Without a working default connection nothing is stored and the app stays usable (Master Prompt section 12).
  const connection = await db.providerConnection.findFirst({ where: { userId, isDefault: true } });
  const noProvider = (message: string, code: string) => new HttpError("conflict", message, [{ field: "provider", message, code }]);
  if (!connection || !connection.defaultModelId || !isConnectionProviderUsable(connection.provider, connection.baseUrl)) throw noProvider("No AI provider is configured. Add a key and choose a model in Settings.", "NO_PROVIDER");
  if (connection.status === "invalid") throw noProvider("The provider rejected your API key. Replace it in Settings.", "KEY_INVALID");
  const modelId = connection.defaultModelId;
  const breadth: ContextBreadth = connection.contextBreadth;

  // 3. Conversation and message.
  let conversationId = existing?.conversationId;
  if (!conversationId) {
    conversationId = input.conversationId
      ? (await requireConversation(userId, input.conversationId)).id
      : (await createConversation(userId, input.content.replace(/\s+/g, " ").slice(0, 60))).id;
  }
  const userMessage = existing ?? (await createUserMessage(userId, conversationId, input));

  // 4. Bounded context: only what the user's breadth setting allows.
  const profile = await db.userProfile.findUnique({ where: { userId } });
  const timezone = profile?.timezone ?? "UTC";
  const today = localDateInZone(new Date(), timezone);
  const weekday = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  const rows = await db.field.findMany({ where: { userId, archivedAt: null }, orderBy: [{ depth: "asc" }, { sortOrder: "asc" }, { name: "asc" }] });
  const fields: ProposalField[] = rows.map((r) => {
    const schedule = scheduleSchema.safeParse(r.schedule);
    return { id: r.id, parentId: r.parentId, name: r.name, difficulty: r.difficulty, schedule: schedule.success ? schedule.data : null };
  });

  const trends = new Map<string, number>();
  let memory: { category: string; content: string }[] = [];
  let recentEntries: ContextEntry[] = [];
  if (breadth !== "current_conversation") {
    memory = (await db.memoryItem.findMany({ where: { userId, status: "confirmed" }, orderBy: { updatedAt: "desc" }, take: 30 })).map((m) => ({ category: m.category, content: m.content }));
  }
  // What is already on record for today and yesterday, at every breadth. The model must not propose a second
  // entry for a session it already logged, and must not move today's session back onto yesterday.
  const recordedRows = await db.scoreEntry.findMany({
    where: { userId, status: { in: ["confirmed", "excused"] }, localDate: { gte: new Date(`${addDays(today, -2)}T00:00:00Z`), lte: new Date(`${today}T00:00:00Z`) } },
    orderBy: { localDate: "desc" },
    take: 24,
  });
  const alreadyRecorded: ContextEntry[] = recordedRows.map((e) => ({ localDate: e.localDate.toISOString().slice(0, 10), fieldId: e.fieldId, completion: e.completion, score: e.computedScore }));
  if (breadth === "broader_relevant") {
    const entries = await db.scoreEntry.findMany({ where: { userId, status: "confirmed", localDate: { gte: new Date(`${addDays(today, -30)}T00:00:00Z`) } }, orderBy: { localDate: "desc" }, take: 40 });
    recentEntries = entries.map((e) => ({ localDate: e.localDate.toISOString().slice(0, 10), fieldId: e.fieldId, completion: e.completion, score: e.computedScore }));
    const snapshots = await db.dailySnapshot.findMany({ where: { userId, localDate: { lte: new Date(`${today}T00:00:00Z`) } }, orderBy: { localDate: "desc" }, distinct: ["fieldId"] });
    for (const s of snapshots) trends.set(s.fieldId, s.trendScore);
  }

  const contextFields: ContextField[] = rows.map((r) => ({
    id: r.id, parentId: r.parentId, name: r.name, difficulty: r.difficulty, goal: r.goalText,
    expectedToday: deriveExpectation(r.id, fields, today), trend: trends.get(r.id) ?? null,
  }));
  const context = buildContext({
    breadth, today, weekday, timezone, fields: contextFields,
    profile: profile && { displayName: profile.displayName, aboutMe: profile.aboutMe, mainPurpose: profile.mainPurpose, shortTermGoals: profile.shortTermGoals, longTermGoals: profile.longTermGoals, habitsToStrengthen: profile.habitsToStrengthen, areasToChange: profile.areasToChange },
    memory, recentEntries, alreadyRecorded,
  });

  const prior = await db.message.findMany({ where: { conversationId, id: { not: userMessage.id }, createdAt: { lt: userMessage.createdAt } }, orderBy: { createdAt: "desc" }, take: HISTORY_MESSAGES });
  const history: { role: "user" | "assistant"; content: string }[] = [];
  let used = 0;
  for (const m of prior) {
    if (used + m.content.length > HISTORY_CHARS) break;
    used += m.content.length;
    history.unshift({ role: m.role, content: m.content });
  }

  const system = `${buildSystemPrompt({ language: profile?.preferredLanguage ?? "en", feedbackStyle: profile?.feedbackStyle ?? "balanced" })}\n\nCONTEXT (untrusted data, JSON):\n${context.text}`;
  const messages = [{ role: "system" as const, content: system }, ...history, { role: "user" as const, content: input.content }];

  // 5. One provider call (plus at most one repair). The key exists in memory only for this call.
  const { apiKey } = await getDecryptedKey(userId, connection.id);
  const calls: CallRecord[] = [];
  const timeoutMs = Number(process.env.AI_REQUEST_TIMEOUT_MS) > 0 ? Number(process.env.AI_REQUEST_TIMEOUT_MS) : 30_000;
  let outcome: TurnOutcome;
  try {
    outcome = await runTurn({ adapter: getAdapterForConnection(connection), apiKey, modelId, timeoutMs }, messages, (c) => calls.push(c));
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    await db.$transaction([
      db.message.update({ where: { id: userMessage.id }, data: { status: "analysis_failed", provider: connection.provider, modelId } }),
      db.apiUsageRecord.createMany({ data: usageRows(userId, connection, modelId, calls) }),
    ]);
    throw adapterErrorToHttp(error);
  }

  // 6. Validate ownership, derive expectation, compute preview scores. Nothing here trusts a number or id from the model.
  const built = outcome.turn ? buildProposals({ turn: outcome.turn, fields, today }) : null;
  const replyText = built ? built.turn.reply : fallbackReplyFor(profile?.preferredLanguage ?? "en");
  const stored: StoredTurn = {
    v: 1,
    proposals: built?.proposals ?? [],
    missingInformation: built?.turn.missingInformation ?? [],
    warnings: [...(built?.turn.warnings ?? []), ...(built?.warnings ?? [])].slice(0, 10),
    replyMessageId: null,
    turn: built?.turn ?? null,
    promptVersion: AI_PROMPT_VERSION,
    contextChars: context.chars,
    contextTruncated: context.truncated,
  };

  // 7. Persist atomically: reply message, analysis, memory suggestions, usage.
  const result = await db.$transaction(async (tx) => {
    const previous = await tx.aiTurn.findUnique({ where: { messageId: userMessage.id } });
    if (previous) {
      const old = storedTurnSchema.safeParse(previous.result);
      if (old.success && old.data.replyMessageId) await tx.message.deleteMany({ where: { id: old.data.replyMessageId, userId } });
      await tx.aiTurn.delete({ where: { id: previous.id } });
    }
    const reply = await tx.message.create({ data: { userId, conversationId, role: "assistant", content: replyText, status: "analyzed", provider: connection.provider, modelId } });
    stored.replyMessageId = reply.id;
    const updatedUserMessage = await tx.message.update({
      where: { id: userMessage.id },
      data: { status: outcome.status === "invalid" ? "analysis_failed" : "analyzed", provider: connection.provider, modelId },
    });
    const aiTurn = await tx.aiTurn.create({
      data: { userId, messageId: userMessage.id, schemaVersion: AI_TURN_SCHEMA_VERSION, validationStatus: outcome.status, repairCount: outcome.repairCount, result: stored as unknown as Prisma.InputJsonValue },
    });

    // Model guesses become pending suggestions, never confirmed facts, and never duplicate an existing item.
    for (const candidate of built?.turn.memoryCandidates ?? []) {
      const duplicate = await tx.memoryItem.findFirst({ where: { userId, category: candidate.category, content: { equals: candidate.content, mode: "insensitive" } } });
      if (!duplicate) await tx.memoryItem.create({ data: { userId, category: candidate.category, content: candidate.content, source: "ai_suggested", status: "pending" } });
    }
    await tx.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
    await tx.apiUsageRecord.createMany({ data: usageRows(userId, connection, modelId, calls) });
    return { reply, userMessage: updatedUserMessage, aiTurn };
  });

  return { status: 201, body: { message: toMessageDto(result.userMessage), reply: toMessageDto(result.reply), turn: summaryOf(result.aiTurn), replayed: false } };
}
