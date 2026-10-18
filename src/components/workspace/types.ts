import type { Note } from "@/contracts/account";
import type { FieldDetail } from "@/contracts/fields";
import type { RadarResponse, ScoreEntry, TrendResponse } from "@/contracts/scoring";
import type { Granularity } from "@/lib/scoring";

/** Everything the detail panel needs, loaded on the server for the selected field. */
export type DetailData = {
  field: FieldDetail;
  granularity: Granularity;
  range: { from: string; to: string };
  trend: TrendResponse;
  entries: ScoreEntry[];
  entriesTotal: number;
  notes: Note[];
  /** Radar of the field's own subfields (with contributions); null for a leaf field. */
  breakdown: RadarResponse | null;
};
