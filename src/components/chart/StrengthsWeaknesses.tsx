"use client";
// Strengths & weaknesses summary over the authoritative rollup scores (D-81 follow-up).
// Purely derived from the radar axes: no fabrication, no trend invention. With fewer than two
// scored axes there is nothing to compare, so the component renders nothing.
import type { RadarAxis } from "@/contracts/scoring";
import { t } from "@/lib/i18n/t";

export function StrengthsWeaknesses({ axes }: { axes: RadarAxis[] }) {
  const scored = axes.filter((axis) => axis.rollupScore !== null);
  if (scored.length < 2) return null;
  const sorted = [...scored].sort((a, b) => (b.rollupScore as number) - (a.rollupScore as number));
  const strongest = sorted[0]!;
  const weakest = sorted.at(-1)!;
  if (strongest.fieldId === weakest.fieldId) return null;
  const qualifiers = (axis: RadarAxis): string => {
    const notes: string[] = [];
    if (axis.confidence < 0.5) notes.push(t("chart.summary.lowConfidence"));
    if (axis.stale) notes.push(t("chart.summary.stale"));
    return notes.length > 0 ? ` (${notes.join(", ")})` : "";
  };
  return (
    <ul className="mb-2 space-y-1 text-sm" aria-label={t("chart.summary.title")}>
      <li>
        <span className="font-medium">{t("chart.summary.strongest", { name: strongest.name, score: (strongest.rollupScore as number).toFixed(1) })}</span>
        <span className="text-fg-muted">{qualifiers(strongest)}</span>
      </li>
      <li>
        <span className="font-medium">{t("chart.summary.weakest", { name: weakest.name, score: (weakest.rollupScore as number).toFixed(1) })}</span>
        <span className="text-fg-muted">{qualifiers(weakest)}</span>
      </li>
    </ul>
  );
}
