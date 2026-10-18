// Typed access to the oracle fixtures (docs/fixtures/scoring-fixtures.json). Keeps tests free of `any`.
import raw from "../../docs/fixtures/scoring-fixtures.json";

export type FixtureCase = { id: string; description: string; expected: unknown };

export const fixtures = raw as unknown as {
  rulesVersion: string;
  tolerance: number;
  maxDailyDrop: number;
  cases: FixtureCase[];
};

export function expectedOf<T>(idPrefix: string): T {
  const found = fixtures.cases.find((c) => c.id.startsWith(idPrefix));
  if (!found) throw new Error(`fixture ${idPrefix} not found`);
  return found.expected as T;
}

export type F1 = {
  entryScores: { gym: number; biceps: number; back: number; lats: number | null };
  trend: { gym: number; biceps: number; backBefore: number; backAfter: number; backAfterRaw: number; backCapApplied: boolean; lats: number };
  backConfidenceAfter: number;
  gymRollup: number;
  gymRollupIfBackNotPlanned: number;
};
export type EntryOnly = { entryScore: number | null; status?: string; trendUnchanged?: boolean };
export type F6 = { observationsForDay: number; dayScore: number };
export type F7 = { d1: number; d5: number; d10: number };
export type F8 = { rollup: number };
export type F10 = { before: number; afterRaw: number; after: number; drop: number; capApplied: boolean };
export type F11 = { trend: number; raw: number; capApplied: boolean };
export type F12 = { after: number; raw: number };
