// Pure helpers for the field hierarchy (REQ-NST-01). No database access; services load rows and call these.
export type FieldNodeLike = { id: string; parentId: string | null; sortOrder: number; name: string };

export type TreeItem<T extends FieldNodeLike> = { field: T; children: TreeItem<T>[] };

const byOrder = (a: FieldNodeLike, b: FieldNodeLike) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

function childrenIndex<T extends FieldNodeLike>(fields: readonly T[]): Map<string | null, T[]> {
  const ids = new Set(fields.map((f) => f.id));
  const index = new Map<string | null, T[]>();
  for (const field of fields) {
    // A parent that is not in the list (for example archived) makes the field a root of this view.
    const key = field.parentId !== null && ids.has(field.parentId) ? field.parentId : null;
    const list = index.get(key) ?? [];
    list.push(field);
    index.set(key, list);
  }
  for (const list of index.values()) list.sort(byOrder);
  return index;
}

export function buildTree<T extends FieldNodeLike>(fields: readonly T[]): TreeItem<T>[] {
  const index = childrenIndex(fields);
  const build = (parent: string | null, seen: Set<string>): TreeItem<T>[] =>
    (index.get(parent) ?? []).filter((f) => !seen.has(f.id)).map((field) => ({
      field,
      children: build(field.id, new Set([...seen, field.id])),
    }));
  return build(null, new Set());
}

/** Depth-first flattening with depth, for indented lists and parent selects. */
export function flattenTree<T extends FieldNodeLike>(items: readonly TreeItem<T>[], depth = 0): { field: T; depth: number }[] {
  return items.flatMap((item) => [{ field: item.field, depth }, ...flattenTree(item.children, depth + 1)]);
}

export function descendantIds(fields: readonly FieldNodeLike[], id: string): string[] {
  const index = childrenIndex(fields);
  const result: string[] = [];
  const stack = [...(index.get(id) ?? [])];
  const seen = new Set<string>([id]);
  while (stack.length > 0) {
    const next = stack.pop() as FieldNodeLike;
    if (seen.has(next.id)) continue;
    seen.add(next.id);
    result.push(next.id);
    stack.push(...(index.get(next.id) ?? []));
  }
  return result;
}

export type Move = { id: string; parentId: string | null; sortOrder: number };

export type MoveResult =
  | { ok: true; depths: Map<string, number> }
  | { ok: false; reason: "unknown_field" | "unknown_parent" | "cycle" | "too_deep" };

/**
 * Applies re-parenting moves to a copy of the tree and validates the result: every moved field and parent must
 * exist, no field may end up under itself, and no field may exceed `maxDepth`. Returns the new depth of every field.
 */
export function applyMoves(fields: readonly FieldNodeLike[], moves: readonly Move[], maxDepth: number): MoveResult {
  const parentOf = new Map(fields.map((f) => [f.id, f.parentId]));
  for (const move of moves) {
    if (!parentOf.has(move.id)) return { ok: false, reason: "unknown_field" };
    if (move.parentId !== null && !parentOf.has(move.parentId)) return { ok: false, reason: "unknown_parent" };
    parentOf.set(move.id, move.parentId);
  }

  const depths = new Map<string, number>();
  for (const field of fields) {
    let depth = 0;
    let cursor = parentOf.get(field.id) ?? null;
    const seen = new Set<string>([field.id]);
    while (cursor !== null) {
      if (seen.has(cursor)) return { ok: false, reason: "cycle" };
      seen.add(cursor);
      depth += 1;
      cursor = parentOf.get(cursor) ?? null;
    }
    if (depth > maxDepth) return { ok: false, reason: "too_deep" };
    depths.set(field.id, depth);
  }
  return { ok: true, depths };
}

/** Height of the subtree below a field: 0 for a leaf. */
export function subtreeHeight(fields: readonly FieldNodeLike[], id: string): number {
  const index = childrenIndex(fields);
  const height = (node: string, seen: Set<string>): number => {
    const kids = (index.get(node) ?? []).filter((k) => !seen.has(k.id));
    return kids.length === 0 ? 0 : 1 + Math.max(...kids.map((k) => height(k.id, new Set([...seen, k.id]))));
  };
  return height(id, new Set([id]));
}
