import { DEFAULT_SELF_WEIGHT, IMPORTANCE_MAX, IMPORTANCE_MIN } from "./constants";

/** Weight of a parent's own trend inside its rollup: explicit value, else 0.4 with an own goal, else 0 (pure rollup). */
export function resolveSelfWeight(selfWeight: number | null, hasOwnGoal: boolean): number {
  if (selfWeight !== null) {
    if (!(selfWeight >= 0 && selfWeight <= 1)) throw new RangeError(`selfWeight must be within 0-1, got ${selfWeight}`);
    return selfWeight;
  }
  return hasOwnGoal ? DEFAULT_SELF_WEIGHT : 0;
}

function assertImportance(importance: number): void {
  if (!(importance >= IMPORTANCE_MIN && importance <= IMPORTANCE_MAX)) {
    throw new RangeError(`importance must be within ${IMPORTANCE_MIN}-${IMPORTANCE_MAX}, got ${importance}`);
  }
}

export type RollupChild = { importance: number; value: number | null };
export type Contributions = { self: number | null; children: (number | null)[] };

/**
 * How many of the parent's 0-10 points come from the parent itself and from each child.
 * Children without data are excluded from the weighting. The parts always add up to the parent's rollup.
 */
export function contributions(selfTrend: number | null, selfWeight: number, children: readonly RollupChild[]): Contributions {
  for (const child of children) assertImportance(child.importance);
  const live = children.filter((child) => child.value !== null);
  const importanceSum = live.reduce((sum, child) => sum + child.importance, 0);

  if (live.length === 0) return { self: selfTrend, children: children.map(() => null) };

  // Without an own trend the children carry the whole parent; with one they carry (1 - selfWeight).
  const childShare = selfTrend === null ? 1 : 1 - selfWeight;
  return {
    self: selfTrend === null ? null : selfWeight * selfTrend,
    children: children.map((child) =>
      child.value === null ? null : childShare * (child.importance / importanceSum) * child.value,
    ),
  };
}

/** Rollup value of a parent, or null when neither it nor any child has data. */
export function rollup(selfTrend: number | null, selfWeight: number, children: readonly RollupChild[]): number | null {
  const parts = contributions(selfTrend, selfWeight, children);
  const childParts = parts.children.filter((value): value is number => value !== null);
  if (parts.self === null && childParts.length === 0) return null;
  return (parts.self ?? 0) + childParts.reduce((sum, value) => sum + value, 0);
}

export type TreeNode = {
  id: string;
  parentId: string | null;
  importance: number;
  selfWeight: number | null;
  hasOwnGoal: boolean;
  /** The node's own trend only. Never include children here (no double counting). */
  selfTrend: number | null;
};

export type TreeResult = {
  rollup: number | null;
  /** Points this node adds to its parent's rollup; null for roots and nodes without data. */
  contributionToParent: number | null;
  /** The node's own share of its own rollup. */
  selfContribution: number | null;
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
    const weight = resolveSelfWeight(node.selfWeight, node.hasOwnGoal);
    const parts = contributions(node.selfTrend, weight, kidValues);
    const value = rollup(node.selfTrend, weight, kidValues);
    results.set(node.id, { rollup: value, contributionToParent: null, selfContribution: parts.self });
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
