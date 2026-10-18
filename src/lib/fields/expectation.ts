// Derives whether an activity was expected on a given day from the schedules the user owns
// (docs/SCORING_RULES.md section 2). The model never decides this. "committed" needs commitment records (later phase).
import { weekdayOf } from "@/lib/scoring/dates";

export type ScheduleLike = {
  weekly: { weekday: number; kind: "expected" | "rest"; sessionPlan?: string | undefined }[];
  sessionPlans: { name: string; fieldIds: string[] }[];
};

export type ExpectationField = { id: string; parentId: string | null; schedule: ScheduleLike | null };
export type DerivedExpectation = "scheduled" | "planned_rest" | "none";

/**
 * Rules, in order:
 * 1. The field's own weekly entry for that weekday: expected -> scheduled, rest -> planned_rest.
 * 2. Walking up the ancestors, nearest first: a rest entry makes the field planned_rest; an expected entry
 *    with a session plan makes it scheduled when the plan lists the field or one of its ancestors below that parent.
 * 3. Otherwise none.
 */
export function deriveExpectation(fieldId: string, fields: readonly ExpectationField[], localDate: string): DerivedExpectation {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const start = byId.get(fieldId);
  if (!start) return "none";
  const weekday = weekdayOf(localDate);

  const own = start.schedule?.weekly.find((w) => w.weekday === weekday);
  if (own) return own.kind === "expected" ? "scheduled" : "planned_rest";

  const below = new Set<string>([start.id]); // the field and the ancestors already walked past
  const seen = new Set<string>([start.id]);
  let cursor = start.parentId !== null ? byId.get(start.parentId) : undefined;
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    const entry = cursor.schedule?.weekly.find((w) => w.weekday === weekday);
    if (entry?.kind === "rest") return "planned_rest";
    if (entry?.kind === "expected" && entry.sessionPlan) {
      const plan = cursor.schedule?.sessionPlans.find((p) => p.name === entry.sessionPlan);
      if (plan?.fieldIds.some((id) => below.has(id))) return "scheduled";
    }
    below.add(cursor.id);
    cursor = cursor.parentId !== null ? byId.get(cursor.parentId) : undefined;
  }
  return "none";
}
