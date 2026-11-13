// Owner-approved (2026-11-12): changing an API key or the default provider must never lose user data
// (Master Prompt section 12, Phase 6 acceptance). This is a TEST-ONLY file: production logic is untouched.
// Seeds a field, a scored activity (ActivityEvent + ScoreEntry), a conversation and a memory item, then
// replaces the provider key and switches the default provider, asserting all of it survives unchanged.
import { afterAll, describe, expect, it } from "vitest";
import { call } from "./api-helpers";
import { installFake, newKey, ready } from "./ai-fixtures";
import { cleanupIntegrationData, hasDatabase, signUpUser } from "./helpers";

describe.skipIf(!hasDatabase)("provider change preserves user data (REQ-SWT / Master Prompt 12)", () => {
  afterAll(() => cleanupIntegrationData());

  it("keeps field, activity, score, conversation and memory across a key replacement and a default switch", async () => {
    const { cookie, userId } = await signUpUser();
    const { getDb } = await import("@/lib/db/client");

    // Today in the user's profile timezone, so the activity is accepted as "not future".
    const profile = await call("GET", "/profile", cookie);
    const timezone = (profile.body?.data as unknown as { timezone: string }).timezone;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());

    // ---- Seed one of each kind of user data ----
    const created = await call("POST", "/fields", cookie, { name: "Preserved" });
    expect(created.status).toBe(201);
    const fieldId = (created.body?.data as unknown as unknown as { id: string }).id;

    const logged = await call(
      "POST",
      "/activities",
      cookie,
      { localDate: today, description: "preserved session", items: [{ fieldId, completion: "complete" }] },
      { "idempotency-key": crypto.randomUUID() },
    );
    expect(logged.status).toBe(201);

    const conversation = await call("POST", "/conversations", cookie, { title: "Preserved conversation" });
    expect(conversation.status).toBe(201);
    const conversationId = (conversation.body?.data as unknown as { id: string }).id;

    const memory = await call("POST", "/memory", cookie, { category: "goal", content: "PRESERVED_MEMORY_ITEM" });
    expect(memory.status).toBe(201);
    const memoryId = (memory.body?.data as unknown as { id: string }).id;

    const before = {
      field: await getDb().field.findUnique({ where: { id: fieldId } }),
      activities: await getDb().activityEvent.count({ where: { userId } }),
      score: await getDb().scoreEntry.findFirst({ where: { userId, fieldId } }),
      conversation: await getDb().conversation.findUnique({ where: { id: conversationId } }),
      memory: await getDb().memoryItem.findUnique({ where: { id: memoryId } }),
    };
    expect(before.field?.name).toBe("Preserved");
    expect(before.activities).toBe(1);
    expect(before.score?.computedScore).not.toBeNull();

    // ---- Connect a provider through the fake adapter and make it the default ----
    installFake();
    await ready(cookie);
    const connections = await call("GET", "/providers/connections?page=1&limit=10", cookie);
    const first = (connections.body?.data?.items as unknown as { id: string }[])[0];
    expect(first).toBeDefined();
    const firstId = first?.id as string;

    // ---- Replace the API key, then add a second connection and switch the default to it ----
    const replaced = await call("PATCH", `/providers/connections/${firstId}`, cookie, { apiKey: newKey() });
    expect(replaced.status).toBe(200);

    installFake();
    const second = await call("POST", "/providers/connections", cookie, { provider: "openrouter", label: "Second", apiKey: newKey() });
    expect(second.status).toBe(201);
    const secondId = (second.body?.data as unknown as unknown as { id: string }).id;
    const switched = await call("PUT", "/providers/default", cookie, {
      connectionId: secondId,
      modelId: "vendor/paid-b",
      contextBreadth: "current_conversation",
      acknowledgedSwitchNotice: true,
    });
    expect(switched.status).toBe(200);

    // ---- Everything survives unchanged ----
    const after = {
      field: await getDb().field.findUnique({ where: { id: fieldId } }),
      activities: await getDb().activityEvent.count({ where: { userId } }),
      score: await getDb().scoreEntry.findFirst({ where: { userId, fieldId } }),
      conversation: await getDb().conversation.findUnique({ where: { id: conversationId } }),
      memory: await getDb().memoryItem.findUnique({ where: { id: memoryId } }),
    };
    expect(after.field?.id).toBe(before.field?.id);
    expect(after.field?.name).toBe("Preserved");
    expect(after.activities).toBe(1);
    expect(after.score?.id).toBe(before.score?.id);
    expect(after.score?.computedScore).toBe(before.score?.computedScore);
    expect(after.conversation?.id).toBe(conversationId);
    expect(after.conversation?.title).toBe("Preserved conversation");
    expect(after.memory?.id).toBe(memoryId);
    expect(after.memory?.content).toBe("PRESERVED_MEMORY_ITEM");

    // The default is exactly one connection, and it is the new one.
    const defaults = await getDb().providerConnection.findMany({ where: { userId, isDefault: true } });
    expect(defaults).toHaveLength(1);
    expect(defaults[0]?.id).toBe(secondId);
  });
});

