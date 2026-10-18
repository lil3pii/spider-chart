// Radar data: top-level or per-parent axes with rollups computed on read (docs/SCORING_RULES.md sections 4 and 6).
import type { RadarResponse } from "@/contracts/scoring";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http/errors";
import {
  RULES_VERSION,
  effectiveTrend,
  resolveSelfWeight,
  rollupTree,
  trendAsOf,
  type TrendSnapshot,
  type TreeNode,
} from "@/lib/scoring";
import { dateOnly, localDateInZone, toLocalDateString } from "@/lib/time";

type Summary = { confidence: number; stale: boolean; observationCount: number; lastObservedOn: string | null };

export async function getRadar(userId: string, query: { parentId?: string | undefined; date?: string | undefined }): Promise<RadarResponse> {
  const db = getDb();

  const profile = await db.userProfile.findUnique({ where: { userId }, select: { timezone: true } });
  const date = query.date ?? localDateInZone(new Date(), profile?.timezone ?? "UTC");

  const fields = await db.field.findMany({ where: { userId, archivedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  if (query.parentId && !fields.some((f) => f.id === query.parentId)) throw new HttpError("not-found", "Field not found");

  const rows = await db.dailySnapshot.findMany({
    where: { userId, fieldId: { in: fields.map((f) => f.id) }, localDate: { lte: dateOnly(date) } },
    orderBy: { localDate: "asc" },
  });
  const snapshotsByField = new Map<string, TrendSnapshot[]>();
  for (const row of rows) {
    const list = snapshotsByField.get(row.fieldId) ?? [];
    list.push({
      localDate: toLocalDateString(row.localDate),
      trend: row.trendScore,
      raw: row.rawTrendScore,
      confidence: row.confidence,
      capped: row.trendScore > row.rawTrendScore + 1e-12,
      observationCount: row.observationCount,
    });
    snapshotsByField.set(row.fieldId, list);
  }

  const own = new Map(
    fields.map((f) => {
      const lookup = trendAsOf(snapshotsByField.get(f.id) ?? [], date);
      return [f.id, { lookup, value: effectiveTrend(lookup) }] as const;
    }),
  );

  const nodes: TreeNode[] = fields.map((f) => ({
    id: f.id,
    parentId: f.parentId,
    importance: f.importanceWeight,
    selfWeight: f.selfWeight,
    hasOwnGoal: Boolean(f.goalText && f.goalText.trim()) || f.schedule !== null,
    selfTrend: own.get(f.id)?.value ?? null,
  }));
  const results = rollupTree(nodes);

  const childrenOf = new Map<string | null, typeof fields>();
  for (const f of fields) {
    const key = f.parentId !== null && fields.some((p) => p.id === f.parentId) ? f.parentId : null;
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), f]);
  }

  // Display-only summary of a node and everything below it (confidence is the stronger of the node's own and the
  // importance-weighted mean of its children; stale means every contributing source is stale).
  const memo = new Map<string, Summary>();
  const summarize = (id: string): Summary => {
    const cached = memo.get(id);
    if (cached) return cached;
    const mine = own.get(id);
    const hasOwn = mine?.value !== null && mine?.value !== undefined;
    const kids = (childrenOf.get(id) ?? []).map((kid) => ({ kid, summary: summarize(kid.id), live: results.get(kid.id)?.rollup !== null }));
    const live = kids.filter((k) => k.live);
    const weightSum = live.reduce((sum, k) => sum + k.kid.importanceWeight, 0);
    const childConfidence = weightSum > 0 ? live.reduce((sum, k) => sum + k.kid.importanceWeight * k.summary.confidence, 0) / weightSum : 0;
    const dates = [hasOwn ? mine?.lookup.snapshot?.localDate ?? null : null, ...live.map((k) => k.summary.lastObservedOn)].filter((d): d is string => d !== null);
    const summary: Summary = {
      confidence: Math.max(hasOwn ? mine?.lookup.snapshot?.confidence ?? 0 : 0, childConfidence),
      stale: (hasOwn ? Boolean(mine?.lookup.stale) : true) && live.every((k) => k.summary.stale),
      observationCount: (hasOwn ? mine?.lookup.snapshot?.observationCount ?? 0 : 0) + live.reduce((sum, k) => sum + k.summary.observationCount, 0),
      lastObservedOn: dates.length > 0 ? dates.sort().at(-1) ?? null : null,
    };
    memo.set(id, summary);
    return summary;
  };

  const parentField = query.parentId ? fields.find((f) => f.id === query.parentId) : undefined;
  const parentResult = parentField ? results.get(parentField.id) : undefined;
  const axesFields = childrenOf.get(query.parentId ?? null) ?? [];
  return {
    date,
    parentId: query.parentId ?? null,
    parent: parentField
      ? {
          fieldId: parentField.id,
          name: parentField.name,
          rollupScore: parentResult?.rollup ?? null,
          selfTrendScore: own.get(parentField.id)?.value ?? null,
          selfContribution: parentResult?.selfContribution ?? null,
          selfWeight: resolveSelfWeight(parentField.selfWeight, Boolean(parentField.goalText && parentField.goalText.trim()) || parentField.schedule !== null),
        }
      : null,
    scaleMax: 10,
    rulesVersion: RULES_VERSION,
    axes: axesFields.map((f) => {
      const result = results.get(f.id);
      const summary = summarize(f.id);
      return {
        fieldId: f.id,
        name: f.name,
        color: f.color,
        rollupScore: result?.rollup ?? null,
        selfTrendScore: own.get(f.id)?.value ?? null,
        confidence: result?.rollup === null || result === undefined ? 0 : summary.confidence,
        stale: result?.rollup === null || result === undefined ? false : summary.stale,
        hasChildren: (childrenOf.get(f.id) ?? []).length > 0,
        observationCount: summary.observationCount,
        lastObservedOn: summary.lastObservedOn,
        contributionToParent: query.parentId ? result?.contributionToParent ?? null : null,
      };
    }),
  };
}
