// Model registry (REQ-MOD-01, REQ-MOD-02): a per-provider catalog cached in the database. Verification flags survive
// refreshes. There is no fallback to another model anywhere in this module.
import type { Paginated } from "@/contracts/common";
import type { modelSchema, NormalizedModel } from "@/contracts/providers";
import { getAdapter } from "@/lib/ai/adapters/registry";
import { AdapterError } from "@/lib/ai/errors";
import { getDb } from "@/lib/db/client";
import { getDecryptedKey, requireConnection } from "./connections";
import { adapterErrorToHttp } from "./provider-errors";

const DEFAULT_TTL_SECONDS = 21_600;

function ttlMs(): number {
  const configured = Number(process.env.MODEL_CACHE_TTL_SECONDS);
  return (Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_TTL_SECONDS) * 1000;
}

async function replaceCatalog(provider: NormalizedModel["provider"], models: NormalizedModel[]): Promise<void> {
  const db = getDb();
  const existing = await db.modelCatalog.findMany({ where: { provider }, select: { modelId: true, structuredOutput: true } });
  // A model proven (or disproven) by a real round trip keeps that verdict across refreshes.
  const kept = new Map(existing.filter((e) => e.structuredOutput !== "unknown").map((e) => [e.modelId, e.structuredOutput]));
  const fetchedAt = new Date();
  await db.$transaction([
    db.modelCatalog.deleteMany({ where: { provider } }),
    db.modelCatalog.createMany({
      skipDuplicates: true,
      data: models
        .filter((m) => m.modelId.length <= 200)
        .map((m) => ({
          provider,
          modelId: m.modelId,
          displayName: m.displayName.slice(0, 200),
          enabled: m.enabled,
          structuredOutput: kept.get(m.modelId) ?? m.structuredOutput,
          isFree: m.isFree,
          maxContext: m.maxContext,
          fetchedAt,
        })),
    }),
  ]);
}

async function ensureCatalog(userId: string, connectionId: string, provider: NormalizedModel["provider"], refresh: boolean): Promise<void> {
  const newest = await getDb().modelCatalog.aggregate({ where: { provider }, _max: { fetchedAt: true }, _count: true });
  const fetchedAt = newest._max.fetchedAt;
  const fresh = fetchedAt !== null && Date.now() - fetchedAt.getTime() < ttlMs();
  if (fresh && !refresh) return;

  try {
    const { apiKey } = await getDecryptedKey(userId, connectionId);
    const models = await getAdapter(provider).listModels(apiKey);
    if (models.length === 0) throw new AdapterError("provider_error", false);
    await replaceCatalog(provider, models);
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    // An older catalog is better than none; an empty one cannot be served, so the error is reported.
    if (newest._count > 0) return;
    throw adapterErrorToHttp(error);
  }
}

export async function listModels(
  userId: string,
  query: { connectionId: string; page: number; limit: number; refresh: boolean; freeOnly: boolean },
): Promise<Paginated<typeof modelSchema>> {
  const connection = await requireConnection(userId, query.connectionId);
  await ensureCatalog(userId, connection.id, connection.provider, query.refresh);

  const where = { provider: connection.provider, enabled: true, ...(query.freeOnly ? { isFree: true } : {}) };
  const [rows, total] = await Promise.all([
    getDb().modelCatalog.findMany({ where, orderBy: [{ displayName: "asc" }, { modelId: "asc" }], skip: (query.page - 1) * query.limit, take: query.limit }),
    getDb().modelCatalog.count({ where }),
  ]);
  return {
    items: rows.map((row) => ({
      provider: row.provider,
      modelId: row.modelId,
      displayName: row.displayName,
      enabled: row.enabled,
      structuredOutput: row.structuredOutput,
      isFree: row.isFree,
      maxContext: row.maxContext,
      fetchedAt: row.fetchedAt ? row.fetchedAt.toISOString() : null,
    })),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}
