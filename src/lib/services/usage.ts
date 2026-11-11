// Usage and cost dashboard use cases (REQ-USE-01..03). Every query is scoped by userId (threat T1).
// Costs reported by the provider stay "actual"; everything else is estimated at READ time from the
// versioned price table (ModelPricingRecord) or left unknown — no pricing data is ever invented and
// no estimate is persisted (D-71).
import type { Paginated } from "@/contracts/common";
import { usageRecordSchema, type UsageQuery, type UsageRecord, type UsageSummary } from "@/contracts/usage";
import { getDb } from "@/lib/db/client";

type UsageRow = Awaited<ReturnType<ReturnType<typeof getDb>["apiUsageRecord"]["findMany"]>>[number];
type PricingRow = Awaited<ReturnType<ReturnType<typeof getDb>["modelPricingRecord"]["findMany"]>>[number];

const DAY_MS = 86_400_000;

function rangeFilter(query: UsageQuery): { createdAt?: { gte?: Date; lt?: Date } } {
  if (query.from === undefined && query.to === undefined) return {};
  const createdAt: { gte?: Date; lt?: Date } = {};
  if (query.from !== undefined) createdAt.gte = new Date(`${query.from}T00:00:00Z`);
  if (query.to !== undefined) createdAt.lt = new Date(new Date(`${query.to}T00:00:00Z`).getTime() + DAY_MS);
  return { createdAt };
}

function whereFor(userId: string, query: UsageQuery) {
  return {
    userId,
    ...(query.provider !== undefined ? { provider: query.provider } : {}),
    ...(query.modelId !== undefined ? { modelId: query.modelId } : {}),
    ...rangeFilter(query),
  };
}

/** Effective price row for an instant: latest effectiveFrom at or before the record, not closed. */
function effectivePricing(rows: PricingRow[], provider: string, modelId: string, at: Date): PricingRow | null {
  const candidates = rows
    .filter((r) => r.provider === provider && r.modelId === modelId && r.effectiveFrom.getTime() <= at.getTime())
    .filter((r) => r.effectiveTo === null || r.effectiveTo.getTime() > at.getTime())
    .sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime());
  return candidates[0] ?? null;
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function toRecord(row: UsageRow, pricing: PricingRow[]): UsageRecord {
  const basis = row.costBasis as UsageRecord["costBasis"];
  if (basis === "actual") {
    return {
      id: row.id, provider: row.provider, modelId: row.modelId, operation: row.operation, success: row.success,
      errorClass: row.errorClass, inputTokens: row.inputTokens, outputTokens: row.outputTokens, durationMs: row.durationMs,
      cost: row.cost === null ? null : Number(row.cost), costBasis: "actual", currency: row.currency, priceSource: null,
      createdAt: row.createdAt.toISOString(),
    };
  }
  // "none" (and any stored "estimated" without its own cost): estimate at read time, transparently.
  const price = effectivePricing(pricing, row.provider, row.modelId, row.createdAt);
  const inputTokens = row.inputTokens;
  const outputTokens = row.outputTokens;
  const canEstimate = price !== null && inputTokens !== null && outputTokens !== null;
  const cost = canEstimate && price !== null && inputTokens !== null && outputTokens !== null
    ? round6(Number(price.inputPer1M) * (inputTokens / 1e6) + Number(price.outputPer1M) * (outputTokens / 1e6))
    : null;
  return {
    id: row.id, provider: row.provider, modelId: row.modelId, operation: row.operation, success: row.success,
    errorClass: row.errorClass, inputTokens: row.inputTokens, outputTokens: row.outputTokens, durationMs: row.durationMs,
    cost, costBasis: canEstimate ? "estimated" : "none", currency: canEstimate ? price.currency : null,
    priceSource: canEstimate ? price.source : null, createdAt: row.createdAt.toISOString(),
  };
}

async function pricingFor(rows: UsageRow[]): Promise<PricingRow[]> {
  if (rows.length === 0) return [];
  const seen = new Map<string, { provider: UsageRow["provider"]; modelId: string }>();
  for (const row of rows) seen.set(`${row.provider}|${row.modelId}`, { provider: row.provider, modelId: row.modelId });
  return getDb().modelPricingRecord.findMany({
    where: { OR: [...seen.values()].map((pair) => ({ provider: pair.provider, modelId: pair.modelId })) },
  });
}

export async function listUsageRecords(userId: string, query: UsageQuery): Promise<Paginated<typeof usageRecordSchema>> {
  const db = getDb();
  const where = whereFor(userId, query);
  const [rows, total] = await Promise.all([
    db.apiUsageRecord.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.limit, take: query.limit }),
    db.apiUsageRecord.count({ where }),
  ]);
  const pricing = await pricingFor(rows);
  return {
    items: rows.map((row) => toRecord(row, pricing)),
    total, page: query.page, limit: query.limit, totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getUsageSummary(userId: string, query: UsageQuery): Promise<UsageSummary> {
  const db = getDb();
  const rows = await db.apiUsageRecord.findMany({
    where: whereFor(userId, query),
    select: { provider: true, modelId: true, inputTokens: true, outputTokens: true, success: true, cost: true, costBasis: true, currency: true, createdAt: true },
  });
  const pricing = await pricingFor(rows as UsageRow[]);
  const records = (rows as UsageRow[]).map((row) => toRecord(row, pricing));

  const byProvider = new Map<UsageRecord["provider"], {
    requests: number; successfulRequests: number; inputTokens: number; outputTokens: number;
    hasInput: boolean; hasOutput: boolean; costActual: number; hasActual: boolean; costEstimated: number; hasEstimated: boolean; currencies: Set<string>;
  }>();
  const total = { requests: 0, successful: 0, inputTokens: 0, outputTokens: 0, hasInput: false, hasOutput: false, costActual: 0, hasActual: false, costEstimated: 0, hasEstimated: false, currency: new Set<string>() };
  for (const record of records) {
    total.requests += 1;
    if (record.success) total.successful += 1;
    if (record.inputTokens !== null) { total.inputTokens += record.inputTokens; total.hasInput = true; }
    if (record.outputTokens !== null) { total.outputTokens += record.outputTokens; total.hasOutput = true; }
    if (record.cost !== null && record.costBasis === "actual") { total.costActual += record.cost; total.hasActual = true; }
    if (record.cost !== null && record.costBasis === "estimated") { total.costEstimated += record.cost; total.hasEstimated = true; }
    if (record.currency) total.currency.add(record.currency);

    const entry = byProvider.get(record.provider) ?? {
      requests: 0, successfulRequests: 0,
      inputTokens: 0, outputTokens: 0, hasInput: false, hasOutput: false,
      costActual: 0, hasActual: false, costEstimated: 0, hasEstimated: false, currencies: new Set<string>(),
    };
    entry.requests += 1;
    if (record.success) entry.successfulRequests += 1;
    if (record.inputTokens !== null) { entry.inputTokens += record.inputTokens; entry.hasInput = true; }
    if (record.outputTokens !== null) { entry.outputTokens += record.outputTokens; entry.hasOutput = true; }
    if (record.cost !== null && record.costBasis === "actual") { entry.costActual += record.cost; entry.hasActual = true; }
    if (record.cost !== null && record.costBasis === "estimated") { entry.costEstimated += record.cost; entry.hasEstimated = true; }
    if (record.currency) entry.currencies.add(record.currency);
    byProvider.set(record.provider, entry);
  }

  const currency = total.currency.size === 1 ? [...total.currency][0] ?? null : null;
  const providerRows = [...byProvider.entries()]
    .sort(([, a], [, b]) => b.requests - a.requests)
    .map(([provider, entry]) => ({
      provider, requests: entry.requests, successfulRequests: entry.successfulRequests,
      inputTokens: entry.hasInput ? entry.inputTokens : null,
      outputTokens: entry.hasOutput ? entry.outputTokens : null,
      costActual: entry.hasActual ? round6(entry.costActual) : null,
      costEstimated: entry.hasEstimated ? round6(entry.costEstimated) : null,
      currency: entry.currencies.size === 1 ? [...entry.currencies][0] ?? null : null,
    }));

  return {
    totalRequests: total.requests,
    successfulRequests: total.successful,
    failedRequests: total.requests - total.successful,
    inputTokens: total.hasInput ? total.inputTokens : null,
    outputTokens: total.hasOutput ? total.outputTokens : null,
    costActual: total.hasActual ? round6(total.costActual) : null,
    costEstimated: total.hasEstimated ? round6(total.costEstimated) : null,
    currency,
    byProvider: providerRows,
  };
}
