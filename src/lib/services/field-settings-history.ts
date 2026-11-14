// Historical field settings for as-of rollups (decision D-81). Rollup-relevant settings
// (importanceWeight, selfWeight) are reconstructed from FieldSettingsRevision records:
// the last revision whose LOCAL day is on or before the requested date wins ("end of the
// relevant local day" policy); keys never revised keep their current row value, and keys
// first revised later keep that revision's recorded `before` value. Known limitations
// (documented in D-81): archivedAt and the profile timezone are not versioned.
import type { Field } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { localDateInZone } from "@/lib/time";

export type RollupSettings = { importanceWeight: number; selfWeight: number | null };

type Baseline = { importanceWeight: string; selfWeight: string };

export async function rollupSettingsAsOf(userId: string, fields: readonly Field[], date: string, timezone: string): Promise<Map<string, RollupSettings>> {
  const ids = fields.map((f) => f.id);
  const revisions = ids.length
    ? await getDb().fieldSettingsRevision.findMany({
        where: { userId, fieldId: { in: ids } },
        orderBy: [{ changedAt: "asc" }, { id: "asc" }],
      })
    : [];

  // Creation-time baseline: the earliest revision's `before` for a key, else the current row value
  // (a key that was never revised never changed, so the row value equals the creation value).
  const baseline = new Map<string, Baseline>();
  const firstBefore = new Map<string, Record<string, unknown>>();
  for (const revision of revisions) {
    const key = `${revision.userId}|${revision.fieldId}`;
    if (!firstBefore.has(key)) firstBefore.set(key, (revision.before ?? {}) as Record<string, unknown>);
  }
  for (const field of fields) {
    const key = `${userId}|${field.id}`;
    const before = firstBefore.get(key) ?? {};
    baseline.set(field.id, {
      importanceWeight: typeof before.importanceWeight === "number" ? String(before.importanceWeight) : String(field.importanceWeight),
      selfWeight: typeof before.selfWeight === "number" || before.selfWeight === null ? String(before.selfWeight) : String(field.selfWeight),
    });
  }

  const result = new Map<string, RollupSettings>();
  for (const field of fields) {
    const base = baseline.get(field.id)!;
    result.set(field.id, { importanceWeight: Number(base.importanceWeight), selfWeight: base.selfWeight === "null" ? null : Number(base.selfWeight) });
  }

  // Apply revisions in order; a revision applies to every local day from its own day forward.
  const localDay = (changedAt: Date) => localDateInZone(changedAt, timezone);
  for (const revision of revisions) {
    if (localDay(revision.changedAt) > date) continue;
    const after = (revision.after ?? {}) as Record<string, unknown>;
    const settings = result.get(revision.fieldId);
    if (!settings) continue;
    if (typeof after.importanceWeight === "number") settings.importanceWeight = after.importanceWeight;
    if (after.selfWeight === null || typeof after.selfWeight === "number") settings.selfWeight = after.selfWeight as number | null;
  }
  return result;
}
