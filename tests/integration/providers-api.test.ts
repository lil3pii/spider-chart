// REQ-KEY-01..06, REQ-MOD-01/02, SECURITY.md T2/T3: keys are encrypted, never returned, never logged; models are cached.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { call, type ApiResponse, type Json } from "./api-helpers";
import { cleanupIntegrationData, hasDatabase, signUpUser } from "./helpers";
import type { AIProviderAdapter, NormalizedModel } from "@/contracts/providers";
import { AdapterError } from "@/lib/ai/errors";
import { setAdapterOverride } from "@/lib/ai/adapters/registry";
import { rateLimiter } from "@/lib/http/rate-limit";

const newKey = () => `sk-or-v1-CANARY${crypto.randomUUID().replaceAll("-", "")}`;
const MODELS: NormalizedModel[] = [
  { provider: "openrouter", modelId: "vendor/free-a:free", displayName: "Alpha Free", enabled: true, structuredOutput: "unknown", isFree: true, maxContext: 32000, fetchedAt: null },
  { provider: "openrouter", modelId: "vendor/paid-b", displayName: "Beta", enabled: true, structuredOutput: "unknown", isFree: false, maxContext: 128000, fetchedAt: null },
  { provider: "openrouter", modelId: "vendor/unknown-c", displayName: "Gamma", enabled: true, structuredOutput: "unknown", isFree: null, maxContext: null, fetchedAt: null },
  { provider: "openrouter", modelId: "vendor/free-d:free", displayName: "Delta Free", enabled: true, structuredOutput: "unknown", isFree: true, maxContext: 8000, fetchedAt: null },
];

type Fake = AIProviderAdapter & { listCalls: number; validateCalls: number; validate: () => Promise<void>; list: () => Promise<NormalizedModel[]> };
function makeFake(): Fake {
  const fake: Fake = {
    id: "openrouter", listCalls: 0, validateCalls: 0,
    validate: async () => undefined,
    list: async () => MODELS,
    async validateConnection() { fake.validateCalls += 1; return fake.validate(); },
    async listModels() { fake.listCalls += 1; return fake.list(); },
    async sendChat() { throw new Error("not used in this test"); },
  };
  return fake;
}

async function captureConsole<T>(run: () => Promise<T>): Promise<{ result: T; output: string }> {
  const lines: string[] = [];
  const original = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  const grab = (...args: unknown[]) => lines.push(args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === "string" ? a : JSON.stringify(a))).join(" "));
  console.log = grab; console.info = grab; console.warn = grab; console.error = grab;
  try {
    return { result: await run(), output: lines.join("\n") };
  } finally {
    Object.assign(console, original);
  }
}

const data = (res: ApiResponse) => res.body?.data as Json & { items: Json[]; total: number };

describe.skipIf(!hasDatabase)("provider connections and keys", () => {
  let fake: Fake;
  beforeEach(async () => {
    fake = makeFake();
    setAdapterOverride("openrouter", fake);
    rateLimiter.reset();
    const { getDb } = await import("@/lib/db/client");
    await getDb().modelCatalog.deleteMany({ where: { provider: "openrouter" } });
  });
  afterAll(async () => {
    setAdapterOverride("openrouter", null);
    await cleanupIntegrationData();
  });

  const add = (cookie: string, label: string, apiKey = newKey(), provider = "openrouter") => call("POST", "/providers/connections", cookie, { provider, label, apiKey });

  it("encrypts the key at rest and never returns it", async () => {
    const { cookie, userId } = await signUpUser();
    const apiKey = newKey();
    const created = await add(cookie, "Main", apiKey);
    expect(created.status).toBe(201);
    expect(JSON.stringify(created.body)).not.toContain("CANARY");
    expect(data(created).keyMask).toBe(`\u2022\u2022\u2022\u2022${apiKey.slice(-4)}`);
    expect(data(created).status).toBe("untested");

    const { getDb } = await import("@/lib/db/client");
    const row = await getDb().providerConnection.findFirstOrThrow({ where: { userId } });
    expect(row.encryptedKey.startsWith("v1.")).toBe(true);
    expect(row.encryptedKey).not.toContain("CANARY");
    expect(row.keyLast4).toBe(apiKey.slice(-4));

    const { getDecryptedKey } = await import("@/lib/services/connections");
    expect((await getDecryptedKey(userId, row.id)).apiKey).toBe(apiKey);

    const list = await call("GET", "/providers/connections", cookie);
    expect(JSON.stringify(list.body)).not.toContain("CANARY");
    expect(JSON.stringify(list.body)).not.toContain("encryptedKey");
  });

  it("validates input and enforces labels and limits", async () => {
    const { cookie } = await signUpUser();
    // D-83: Anthropic has a native adapter and connects successfully; a provider id outside the
    // request contract is rejected by the schema itself.
    expect((await add(cookie, "Anthropic", newKey(), "anthropic")).status).toBe(201);
    expect((await add(cookie, "Spaces", "sk-or v1 key with spaces")).body?.error?.errors?.[0]?.code).toBe("INVALID_FORMAT");
    expect((await add(cookie, "Short", "short")).status).toBe(400);
    expect((await call("POST", "/providers/connections", cookie, { provider: "openrouter", label: "x", apiKey: newKey(), extra: 1 })).status).toBe(400);
    expect((await add(cookie, "Dup")).status).toBe(201);
    expect((await add(cookie, "Dup")).status).toBe(409);
    for (let i = 0; i < 8; i++) expect((await add(cookie, `Key ${i}`)).status).toBe(201);
    // With Anthropic now counting toward the limit (D-83), the 10-connection cap is reached here.
    expect((await add(cookie, "Eleventh")).status).toBe(409);
  });

  it("isolates users completely", async () => {
    const a = await signUpUser();
    const b = await signUpUser();
    const id = data(await add(a.cookie, "Mine")).id as string;
    expect((await call("GET", "/providers/connections", b.cookie)).body?.data.total).toBe(0);
    expect((await call("PATCH", `/providers/connections/${id}`, b.cookie, { label: "x" })).status).toBe(404);
    expect((await call("DELETE", `/providers/connections/${id}`, b.cookie)).status).toBe(404);
    expect((await call("POST", `/providers/connections/${id}/test`, b.cookie)).status).toBe(404);
    expect((await call("GET", `/providers/models?connectionId=${id}`, b.cookie)).status).toBe(404);
    expect((await call("PUT", "/providers/default", b.cookie, { connectionId: id, modelId: "x", contextBreadth: "current_conversation", acknowledgedSwitchNotice: true })).status).toBe(404);
    expect(fake.validateCalls + fake.listCalls).toBe(0);
  });

  it("replaces a key with a new ciphertext and resets its status; rename keeps the ciphertext", async () => {
    const { cookie, userId } = await signUpUser();
    const { getDb } = await import("@/lib/db/client");
    const first = newKey();
    const id = data(await add(cookie, "Main", first)).id as string;
    await call("POST", `/providers/connections/${id}/test`, cookie);
    const before = await getDb().providerConnection.findFirstOrThrow({ where: { userId } });
    expect(before.status).toBe("valid");

    await call("PATCH", `/providers/connections/${id}`, cookie, { label: "Renamed" });
    const renamed = await getDb().providerConnection.findFirstOrThrow({ where: { userId } });
    expect(renamed.encryptedKey).toBe(before.encryptedKey);
    expect(renamed.status).toBe("valid");

    const second = newKey();
    const replaced = await call("PATCH", `/providers/connections/${id}`, cookie, { apiKey: second });
    expect(JSON.stringify(replaced.body)).not.toContain("CANARY");
    const after = await getDb().providerConnection.findFirstOrThrow({ where: { userId } });
    expect(after.encryptedKey).not.toBe(before.encryptedKey);
    expect(after.keyLast4).toBe(second.slice(-4));
    expect(after.status).toBe("untested");
    const { getDecryptedKey } = await import("@/lib/services/connections");
    expect((await getDecryptedKey(userId, id)).apiKey).toBe(second);
  });

  it("really deletes the key (REQ-KEY-05)", async () => {
    const { cookie, userId } = await signUpUser();
    const id = data(await add(cookie, "Main")).id as string;
    expect((await call("DELETE", `/providers/connections/${id}`, cookie)).status).toBe(204);
    const { getDb } = await import("@/lib/db/client");
    expect(await getDb().providerConnection.count({ where: { userId } })).toBe(0);
    expect((await call("DELETE", `/providers/connections/${id}`, cookie)).status).toBe(404);
  });

  it("tests a key against the provider and records the typed outcome", async () => {
    const { cookie } = await signUpUser();
    const id = data(await add(cookie, "Main")).id as string;

    const good = await call("POST", `/providers/connections/${id}/test`, cookie);
    expect(good.body?.data).toMatchObject({ ok: true, status: "valid", errorCode: null });

    for (const [code, status] of [["invalid_key", "invalid"], ["rate_limited", "rate_limited"], ["network_error", "error"], ["timeout", "error"]] as const) {
      fake.validate = async () => { throw new AdapterError(code, false); };
      const res = await call("POST", `/providers/connections/${id}/test`, cookie);
      expect(res.status).toBe(200);
      expect(res.body?.data).toMatchObject({ ok: false, status, errorCode: code });
    }
    const list = await call("GET", "/providers/connections", cookie);
    expect(list.body?.data.items[0]).toMatchObject({ status: "error", lastError: "timeout" });
  });

  it("rate-limits connection tests and sends Retry-After", async () => {
    const { cookie } = await signUpUser();
    const id = data(await add(cookie, "Main")).id as string;
    for (let i = 0; i < 6; i++) expect((await call("POST", `/providers/connections/${id}/test`, cookie)).status).toBe(200);
    const blocked = await call("POST", `/providers/connections/${id}/test`, cookie);
    expect(blocked.status).toBe(429);
    expect(blocked.body?.error?.type).toBe("rate-limited");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("reports an unreadable stored key as a conflict instead of crashing", async () => {
    const { cookie, userId } = await signUpUser();
    const id = data(await add(cookie, "Main")).id as string;
    const { getDb } = await import("@/lib/db/client");
    await getDb().providerConnection.updateMany({ where: { userId }, data: { encryptedKey: "v1.1.AAAA.AAAA.AAAA" } });
    const res = await call("POST", `/providers/connections/${id}/test`, cookie);
    expect(res.status).toBe(409);
    expect(fake.validateCalls).toBe(0);
  });

  it("never leaks a key through logs or error responses, even when a provider call fails unexpectedly", async () => {
    const { cookie } = await signUpUser();
    const apiKey = newKey();
    const { result, output } = await captureConsole(async () => {
      const created = await add(cookie, "Main", apiKey);
      const id = data(created).id as string;
      fake.validate = async () => { throw new Error(`provider echoed ${apiKey}`); };
      const crashed = await call("POST", `/providers/connections/${id}/test`, cookie);
      await add(cookie, "Main", apiKey); // duplicate label
      await call("GET", `/providers/models?connectionId=${id}&refresh=true`, cookie);
      return { created, crashed };
    });
    expect(result.crashed.status).toBe(500);
    expect(JSON.stringify(result.crashed.body)).not.toContain("CANARY");
    expect(output).not.toContain("CANARY");
    expect(output).not.toContain(apiKey);
  });

  describe("model registry", () => {
    async function connection(cookie: string, label = "Main") {
      const id = data(await add(cookie, label)).id as string;
      await call("POST", `/providers/connections/${id}/test`, cookie);
      return id;
    }

    it("fetches once, serves the cache within the TTL, and refreshes on request", async () => {
      const { cookie } = await signUpUser();
      const id = await connection(cookie);
      const first = await call("GET", `/providers/models?connectionId=${id}`, cookie);
      expect(first.body?.data.total).toBe(4);
      expect(fake.listCalls).toBe(1);
      await call("GET", `/providers/models?connectionId=${id}`, cookie);
      await call("GET", `/providers/models?connectionId=${id}&page=1&limit=2`, cookie);
      expect(fake.listCalls).toBe(1);
      await call("GET", `/providers/models?connectionId=${id}&refresh=true`, cookie);
      expect(fake.listCalls).toBe(2);
    });

    it("filters free models, paginates, and never reports structured output as verified on its own", async () => {
      const { cookie } = await signUpUser();
      const id = await connection(cookie);
      const free = await call("GET", `/providers/models?connectionId=${id}&freeOnly=true`, cookie);
      expect((free.body?.data.items as Json[]).map((m) => m.modelId)).toEqual(["vendor/free-a:free", "vendor/free-d:free"]);
      const page = await call("GET", `/providers/models?connectionId=${id}&page=2&limit=3`, cookie);
      expect(page.body?.data.items).toHaveLength(1);
      expect(page.body?.data.total).toBe(4);
      const all = await call("GET", `/providers/models?connectionId=${id}`, cookie);
      expect((all.body?.data.items as Json[]).every((m) => m.structuredOutput === "unknown")).toBe(true);
      const unknownPrice = (all.body?.data.items as Json[]).find((m) => m.modelId === "vendor/unknown-c");
      expect(unknownPrice?.isFree).toBeNull();
    });

    it("keeps a verification verdict across refreshes", async () => {
      const { cookie } = await signUpUser();
      const id = await connection(cookie);
      await call("GET", `/providers/models?connectionId=${id}`, cookie);
      const { getDb } = await import("@/lib/db/client");
      await getDb().modelCatalog.update({ where: { provider_modelId: { provider: "openrouter", modelId: "vendor/paid-b" } }, data: { structuredOutput: "verified" } });
      await call("GET", `/providers/models?connectionId=${id}&refresh=true`, cookie);
      const row = await getDb().modelCatalog.findUniqueOrThrow({ where: { provider_modelId: { provider: "openrouter", modelId: "vendor/paid-b" } } });
      expect(row.structuredOutput).toBe("verified");
    });

    it("serves the old catalog if a refresh fails, but reports the typed error when there is none", async () => {
      const { cookie } = await signUpUser();
      const id = await connection(cookie);
      fake.list = async () => { throw new AdapterError("network_error", true); };
      const empty = await call("GET", `/providers/models?connectionId=${id}`, cookie);
      expect(empty.status).toBe(502);
      expect(empty.body?.error?.type).toBe("provider-error");

      fake.list = async () => MODELS;
      await call("GET", `/providers/models?connectionId=${id}`, cookie);
      fake.list = async () => { throw new AdapterError("timeout", true); };
      const stale = await call("GET", `/providers/models?connectionId=${id}&refresh=true`, cookie);
      expect(stale.status).toBe(200);
      expect(stale.body?.data.total).toBe(4);
    });

    it("maps rate limits and timeouts of an empty catalog to their own errors", async () => {
      const { cookie } = await signUpUser();
      const id = await connection(cookie);
      fake.list = async () => { throw new AdapterError("rate_limited", true, 12); };
      const limited = await call("GET", `/providers/models?connectionId=${id}`, cookie);
      expect(limited.status).toBe(429);
      expect(limited.headers.get("retry-after")).toBe("12");
      fake.list = async () => { throw new AdapterError("timeout", true); };
      expect((await call("GET", `/providers/models?connectionId=${id}`, cookie)).status).toBe(504);
    });

    it("rate-limits explicit refreshes", async () => {
      const { cookie } = await signUpUser();
      const id = await connection(cookie);
      for (let i = 0; i < 6; i++) expect((await call("GET", `/providers/models?connectionId=${id}&refresh=true`, cookie)).status).toBe(200);
      expect((await call("GET", `/providers/models?connectionId=${id}&refresh=true`, cookie)).status).toBe(429);
    });
  });

  describe("default model and provider switching", () => {
    const body = (connectionId: string, extra: Json = {}) => ({ connectionId, modelId: "vendor/paid-b", contextBreadth: "memory_summary", acknowledgedSwitchNotice: false, ...extra });
    async function ready(cookie: string, label: string) {
      const id = data(await add(cookie, label)).id as string;
      await call("POST", `/providers/connections/${id}/test`, cookie);
      await call("GET", `/providers/models?connectionId=${id}`, cookie);
      return id;
    }

    it("sets the first default without a notice and stores the context breadth", async () => {
      const { cookie } = await signUpUser();
      const id = await ready(cookie, "Main");
      const res = await call("PUT", "/providers/default", cookie, body(id));
      expect(res.status).toBe(200);
      expect(res.body?.data).toMatchObject({ isDefault: true, defaultModelId: "vendor/paid-b", contextBreadth: "memory_summary" });
    });

    it("rejects a model that is not in the registry (no silent fallback)", async () => {
      const { cookie } = await signUpUser();
      const id = await ready(cookie, "Main");
      const res = await call("PUT", "/providers/default", cookie, body(id, { modelId: "vendor/does-not-exist" }));
      expect(res.status).toBe(400);
      expect(res.body?.error?.errors?.[0]?.code).toBe("MODEL_NOT_FOUND");
    });

    it("requires the switch notice for another connection, and keeps exactly one default", async () => {
      const { cookie, userId } = await signUpUser();
      const a = await ready(cookie, "A");
      const b = await ready(cookie, "B");
      await call("PUT", "/providers/default", cookie, body(a));

      const refused = await call("PUT", "/providers/default", cookie, body(b));
      expect(refused.status).toBe(400);
      expect(refused.body?.error?.errors?.[0]?.code).toBe("SWITCH_NOTICE_REQUIRED");

      expect((await call("PUT", "/providers/default", cookie, body(b, { acknowledgedSwitchNotice: true }))).status).toBe(200);
      const { getDb } = await import("@/lib/db/client");
      const defaults = await getDb().providerConnection.findMany({ where: { userId, isDefault: true } });
      expect(defaults.map((d) => d.id)).toEqual([b]);

      // Changing the model of the current default is not a switch.
      expect((await call("PUT", "/providers/default", cookie, body(b, { modelId: "vendor/free-a:free" }))).status).toBe(200);
      expect(await getDb().auditEvent.count({ where: { actorId: userId, action: "provider.default_changed" } })).toBe(3);
    });

    it("does not allow a rejected key to become the default", async () => {
      const { cookie } = await signUpUser();
      const id = await ready(cookie, "Main");
      fake.validate = async () => { throw new AdapterError("invalid_key", false); };
      await call("POST", `/providers/connections/${id}/test`, cookie);
      expect((await call("PUT", "/providers/default", cookie, body(id))).status).toBe(409);
    });

    it("keeps history and data when a key is replaced or the default changes", async () => {
      const { cookie, userId } = await signUpUser();
      const { getDb } = await import("@/lib/db/client");
      const field = await getDb().field.create({ data: { userId, name: "Study", color: "#112233" } });
      const id = await ready(cookie, "Main");
      await call("PATCH", `/providers/connections/${id}`, cookie, { apiKey: newKey() });
      expect(await getDb().field.count({ where: { id: field.id } })).toBe(1);
    });
  });
});
