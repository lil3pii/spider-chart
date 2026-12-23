// Radar data: top-level or per-parent axes with rollups computed on read (docs/SCORING_RULES.md sections 4 and 6).
// Dynamic Hybrid rollup (D-81): the parent participates with 0.4 (or its explicit selfWeight) only when it has a
// valid effectiveTrend; historical dates use settings reconstructed from FieldSettingsRevision as of that day.
import type { RadarResponse } from "@/contracts/scoring";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http/errors";
import {
  NEUTRAL_BASELINE,
  RULES_VERSION,
  chartScale,
  effectiveTrend,
  resolveSelfWeight,
  rollupTree,
  trendAsOf,
  type TrendSnapshot,
  type TreeNode,
} from "@/lib/scoring";
import { rollupSettingsAsOf } from "./field-settings-history";
import { dateOnly, localDateInZone, toLocalDateString } from "@/lib/time";

type Summary = { observationCount: number; lastObservedOn: string | null };

export async function getRadar(userId: string, query: { parentId?: string | undefined; date?: string | undefined }): Promise<RadarResponse> {
  const db = getDb();

  const profile = await db.userProfile.findUnique({ where: { userId }, select: { timezone: true } });
  const timezone = profile?.timezone ?? "UTC";
  const date = query.date ?? localDateInZone(new Date(), timezone);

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
      atCeiling: row.trendScore >= 10 - 1e-9,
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

  // Historical settings as of the end of the requested local day (D-81); for today this equals the current rows.
  const settings = await rollupSettingsAsOf(userId, fields, date, timezone);

  const nodes: TreeNode[] = fields.map((f) => {
    const ownEntry = own.get(f.id);
    const fieldSettings = settings.get(f.id);
    return {
      id: f.id,
      parentId: f.parentId,
      importance: fieldSettings?.importanceWeight ?? f.importanceWeight,
      selfWeight: fieldSettings ? fieldSettings.selfWeight : f.selfWeight,
      selfTrend: ownEntry?.value ?? null,
      selfStale: ownEntry?.lookup.stale ?? false,
      selfConfidence: ownEntry?.lookup.snapshot?.confidence ?? null,
    };
  });
  const results = rollupTree(nodes);

  const childrenOf = new Map<string | null, typeof fields>();
  for (const f of fields) {
    const key = f.parentId !== null && fields.some((p) => p.id === f.parentId) ? f.parentId : null;
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), f]);
  }

  // Display-only per-node observation summary (counts and recency; confidence/stale come from the tree).
  const memo = new Map<string, Summary>();
  const summarize = (id: string): Summary => {
    const cached = memo.get(id);
    if (cached) return cached;
    const mine = own.get(id);
    const hasOwn = mine?.value !== null && mine?.value !== undefined;
    const kids = (childrenOf.get(id) ?? []).map((kid) => summarize(kid.id));
    const dates = [hasOwn ? mine?.lookup.snapshot?.localDate ?? null : null, ...kids.map((k) => k.lastObservedOn)].filter((d): d is string => d !== null);
    const summary: Summary = {
      observationCount: (hasOwn ? mine?.lookup.snapshot?.observationCount ?? 0 : 0) + kids.reduce((sum, k) => sum + k.observationCount, 0),
      lastObservedOn: dates.length > 0 ? dates.sort().at(-1) ?? null : null,
    };
    memo.set(id, summary);
    return summary;
  };

  const parentField = query.parentId ? fields.find((f) => f.id === query.parentId) : undefined;
  const parentResult = parentField ? results.get(parentField.id) : undefined;
  const parentSettings = parentField ? settings.get(parentField.id) : undefined;
  const axesFields = childrenOf.get(query.parentId ?? null) ?? [];
  const axes = axesFields.map((f) => {
    const result = results.get(f.id);
    const summary = summarize(f.id);
    return {
      fieldId: f.id,
      name: f.name,
      color: f.color,
      rollupScore: result?.rollup ?? null,
      selfTrendScore: own.get(f.id)?.value ?? null,
      confidence: result?.confidence ?? 0,
      stale: result?.allContributorsStale ?? false,
      hasStaleContributor: result?.hasStaleContributor ?? false,
      allContributorsStale: result?.allContributorsStale ?? false,
      hasChildren: (childrenOf.get(f.id) ?? []).length > 0,
      observationCount: summary.observationCount,
      lastObservedOn: summary.lastObservedOn,
      contributionToParent: query.parentId ? result?.contributionToParent ?? null : null,
    };
  });

  // The scale opens up past 10 only when every drawn value is already pinned at the top.
  const scale = chartScale([parentResult?.rollup ?? null, ...axes.map((axis) => axis.rollupScore)]);
  const allAtCeiling = scale.atCeiling;
  const scaleMax = scale.max;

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
          selfWeight: resolveSelfWeight(parentSettings?.selfWeight ?? parentField.selfWeight),
        }
      : null,
    scaleMax,
    baseline: NEUTRAL_BASELINE,
    scaleAtCeiling: allAtCeiling,
    rulesVersion: RULES_VERSION,
    axes,
  };
}
