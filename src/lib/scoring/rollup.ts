// Dynamic Hybrid Parent/Child Rollup (decision D-81, docs/SCORING_RULES.md sections 4 and 6).
// The parent participates with the configured (or default 0.4) weight only when it has a valid
// effectiveTrend; a valid zero is data; missing/expired data renormalizes to the other side;
// explicit selfWeight 0/1 disable a whole group, and a disabled-only situation is null, never zero.
import { DEFAULT_SELF_WEIGHT, IMPORTANCE_MAX, IMPORTANCE_MIN } from "./constants";

/**
 * Allocation weight of the parent's own trend: the explicit configured value, else the dynamic
 * default 0.4 (which only matters when the parent actually participates — a missing parent trend
 * renormalizes to the children regardless). goalText/schedule no longer influence this (D-81).
 */
export function resolveSelfWeight(selfWeight: number | null): number {
  if (selfWeight !== null) {
    if (!(selfWeight >= 0 && selfWeight <= 1)) throw new RangeError(`selfWeight must be within 0-1, got ${selfWeight}`);
    return selfWeight;
  }
  return DEFAULT_SELF_WEIGHT;
}

function assertImportance(importance: number): void {
  if (!(importance >= IMPORTANCE_MIN && importance <= IMPORTANCE_MAX)) {
    throw new RangeError(`importance must be within ${IMPORTANCE_MIN}-${IMPORTANCE_MAX}, got ${importance}`);
  }
}

export type RollupChild = { importance: number; value: number | null };
export type Contributions = { self: number | null; children: (number | null)[] };

/**
 * How many of the parent's 0-10 points come from the parent itself and from each child, using
 * participation allocation coefficients (never score shares of the final number):
 *  - both sides participate: parent w, children 1-w normalized by importance among live children;
 *  - only one side participates: that side takes the full 1 (renormalized);
 *  - explicit selfWeight 0 disables the parent, explicit 1 disables the children — when the disabled
 *    side was the only participant the result is null, not a silent override.
 * Children without data are excluded from the weighting. The parts always add up to the rollup.
 */
export function contributions(selfTrend: number | null, selfWeight: number | null, children: readonly RollupChild[]): Contributions {
  for (const child of children) assertImportance(child.importance);
  const w = resolveSelfWeight(selfWeight);
  const live = children.filter((child) => child.value !== null);
  const importanceSum = live.reduce((sum, child) => sum + child.importance, 0);
  const parentParticipates = selfTrend !== null && w > 0;
  const childrenParticipate = live.length > 0 && w < 1;

  if (!parentParticipates && !childrenParticipate) return { self: null, children: children.map(() => null) };
  if (!childrenParticipate) return { self: selfTrend, children: children.map(() => null) };
  if (!parentParticipates) {
    return {
      self: null,
      children: children.map((child) => (child.value === null ? null : (child.importance / importanceSum) * child.value)),
    };
  }
  return {
    self: w * selfTrend,
    children: children.map((child) => (child.value === null ? null : (1 - w) * (child.importance / importanceSum) * child.value)),
  };
}

/** Rollup value of a parent, or null when neither it nor any eligible child has data. */
export function rollup(selfTrend: number | null, selfWeight: number | null, children: readonly RollupChild[]): number | null {
  const parts = contributions(selfTrend, selfWeight, children);
  const childParts = parts.children.filter((value): value is number => value !== null);
  if (parts.self === null && childParts.length === 0) return null;
  return (parts.self ?? 0) + childParts.reduce((sum, value) => sum + value, 0);
}

export type TreeNode = {
  id: string;
  parentId: string | null;
  importance: number;
  /** Explicit configured weight, or null for the dynamic 0.4 default (D-81). */
  selfWeight: number | null;
  /** The node's own trend only. Never include children here (no double counting). */
  selfTrend: number | null;
  /** Whether the node's own trend is stale (14-60 days). Expired trends arrive as null. */
  selfStale?: boolean;
  /** Evidence confidence of the node's own trend (leaf: min(1, decayed mass/3)). */
  selfConfidence?: number | null;
};

export type TreeResult = {
  rollup: number | null;
  /** Points this node adds to its parent's rollup; null for roots and nodes without data. */
  contributionToParent: number | null;
  /** The node's own share of its own rollup. */
  selfContribution: number | null;
  /** Allocation-weighted confidence of the participating sources (null without data). */
  confidence: number | null;
  /** At least one participating source is stale. */
  hasStaleContributor: boolean;
  /** Every participating source is stale. */
  allContributorsStale: boolean;
};

/** Rollups for a whole field tree. Orphans (unknown parent) are treated as roots. Throws on cycles. */
export function rollupTree(nodes: readonly TreeNode[]): Map<string, TreeResult> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const childrenOf = new Map<string, TreeNode[]>();
  for (const node of nodes) {
    if (node.parentId !== null && byId.has(node.parentId)) {
      const list = childrenOf.get(node.parentId) ?? [];
      list.push(node);
      childrenOf.set(node.parentId, list);
    }
  }

  const results = new Map<string, TreeResult>();
  const visiting = new Set<string>();

  function compute(node: TreeNode): number | null {
    if (visiting.has(node.id)) throw new Error(`cycle detected at field ${node.id}`);
    visiting.add(node.id);
    const kids = childrenOf.get(node.id) ?? [];
    const kidValues: RollupChild[] = kids.map((kid) => ({ importance: kid.importance, value: compute(kid) }));
    const parts = contributions(node.selfTrend, node.selfWeight, kidValues);
    const value = rollup(node.selfTrend, node.selfWeight, kidValues);
    results.set(node.id, { rollup: value, contributionToParent: null, selfContribution: parts.self, confidence: null, hasStaleContributor: false, allContributorsStale: false });

    // Confidence and staleness use the same participation allocation as the score (D-81).
    const w = resolveSelfWeight(node.selfWeight);
    const parentParticipates = node.selfTrend !== null && w > 0;
    const liveIndexes = kidValues.map((v, index) => ({ v, index })).filter(({ v }) => v.value !== null && w < 1);
    const childrenParticipate = liveIndexes.length > 0;
    const parentConf = parentParticipates ? node.selfConfidence ?? null : null;
    const childConf = childrenParticipate
      ? liveIndexes.reduce((sum, { v, index }) => sum + (v.importance / liveIndexes.reduce((s, x) => s + x.v.importance, 0)) * (results.get(kids[index]!.id)!.confidence ?? 0), 0)
      : null;
    results.get(node.id)!.confidence =
      parentParticipates && childrenParticipate
        ? w * (parentConf ?? 0) + (1 - w) * (childConf ?? 0)
        : parentParticipates
          ? parentConf
          : childrenParticipate
            ? childConf
            : null;

    const ownStale = parentParticipates ? Boolean(node.selfStale) : null;
    const childHas = liveIndexes.map(({ index }) => results.get(kids[index]!.id)!.hasStaleContributor);
    const childAll = liveIndexes.map(({ index }) => results.get(kids[index]!.id)!.allContributorsStale);
    const staleSignals = [...(ownStale === null ? [] : [ownStale]), ...childHas, ...childAll];
    results.get(node.id)!.hasStaleContributor = staleSignals.some(Boolean);
    results.get(node.id)!.allContributorsStale = staleSignals.length > 0 && staleSignals.every(Boolean);

    kids.forEach((kid, index) => {
      const existing = results.get(kid.id);
      if (existing) existing.contributionToParent = parts.children[index] ?? null;
    });
    visiting.delete(node.id);
    return value;
  }

  for (const node of nodes) if (!results.has(node.id)) compute(node);
  return results;
}
