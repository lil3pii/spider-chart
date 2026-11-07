"use client";
import type { Field } from "@/contracts/fields";
import type { RadarAxis, ScoreEntry } from "@/contracts/scoring";
import type { Granularity } from "@/lib/scoring";
import { difficultyCeiling } from "@/lib/scoring";
import { TrendChart } from "@/components/chart/TrendChart";
import { EntryActions } from "@/components/fields/EntryActions";
import { ManualLogForm } from "@/components/fields/ManualLogForm";
import { NotesSection } from "@/components/fields/NotesSection";
import type { DetailData } from "@/components/workspace/types";
import { Button } from "@/components/ui/Button";
import { descendantIds, buildTree, flattenTree } from "@/lib/fields/tree";
import { t } from "@/lib/i18n/t";

type Props = {
  detail: DetailData;
  fields: Field[];
  /** This field's axis in the chart that is currently shown (carries its contribution to the parent). */
  axis: RadarAxis | null;
  today: string;
  onGranularity: (granularity: Granularity) => void;
  onOpenSub: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onClose: () => void;
  onChanged: () => void;
};

const GRANULARITIES: Granularity[] = ["day", "week", "month"];
const fmt = (value: number | null) => (value === null ? t("detail.score.none") : value.toFixed(1));

function entryScoreText(entry: ScoreEntry): string {
  return entry.computedScore === null ? "\u2014" : entry.computedScore.toFixed(1);
}

function assessmentText(entry: ScoreEntry): string {
  const base = t(`completion.${entry.completion}` as const);
  return entry.partialRatio !== null ? `${base} (${t("completion.partialRatio", { value: entry.partialRatio * 100 })})` : base;
}

export function FieldDetailPanel({ detail, fields, axis, today, onGranularity, onOpenSub, onEdit, onArchive, onClose, onChanged }: Props) {
  const { field } = detail;
  const hasChildren = fields.some((f) => f.parentId === field.id);
  const latestDaily = detail.trend.points.at(-1)?.dailyScore ?? null;
  const contribution = axis?.contributionToParent ?? null;
  const selfContribution = detail.breakdown?.parent?.selfContribution ?? null;
  const logFields = [field.id, ...descendantIds(fields, field.id)];
  const logRows = flattenTree(buildTree(fields.filter((f) => logFields.includes(f.id)))).map(({ field: f, depth }) => ({ field: f, depth }));
  const weekly = field.schedule?.weekly ?? [];

  return (
    <section className="space-y-6 rounded-lg border border-line bg-surface p-4" aria-labelledby="detail-heading">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="detail-heading" className="flex items-center gap-2 text-lg font-semibold">
            <span aria-hidden="true" className="inline-block h-4 w-4 shrink-0 rounded-sm" style={{ background: field.color }} />
            <span className="truncate">{field.name}</span>
          </h2>
          {field.description ? <p className="text-fg-muted">{field.description}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {hasChildren ? <Button variant="secondary" onClick={onOpenSub}>{t("detail.openSub")}</Button> : null}
          <Button variant="secondary" onClick={onEdit}>{t("action.edit")}</Button>
          <Button variant="secondary" onClick={onArchive}>{t("action.archive")}</Button>
          <Button variant="secondary" onClick={onClose}>{t("detail.close")}</Button>
        </div>
      </header>

      <section aria-labelledby="scores-heading" className="space-y-2">
        <h3 id="scores-heading" className="text-base font-semibold">{t("detail.scores")}</h3>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><dt className="text-sm text-fg-muted">{t("detail.score.rollup")}</dt><dd className="text-xl font-semibold">{fmt(axis?.rollupScore ?? null)}</dd></div>
          <div><dt className="text-sm text-fg-muted">{t("detail.score.own")}</dt><dd className="text-xl font-semibold">{fmt(axis?.selfTrendScore ?? null)}</dd></div>
          <div><dt className="text-sm text-fg-muted">{t("detail.score.daily")}</dt><dd className="text-xl font-semibold">{fmt(latestDaily)}</dd></div>
          <div>
            <dt className="text-sm text-fg-muted">{t("detail.score.contribution")}</dt>
            <dd className="text-xl font-semibold">{contribution !== null ? t("detail.score.contribution.value", { value: contribution.toFixed(2) }) : t("detail.score.none")}</dd>
          </div>
        </dl>
        <p className="text-sm text-fg-muted">{t("detail.score.explain")}</p>
        {axis && axis.rollupScore !== null ? <p className="text-sm text-fg-muted">{t("detail.confidence", { value: Math.round(axis.confidence * 100) })}</p> : null}
        {axis?.stale ? <p className="text-sm text-warning">{t("detail.score.stale")}</p> : null}
        {axis?.lastObservedOn ? <p className="text-sm text-fg-muted">{t("detail.score.lastObserved", { date: axis.lastObservedOn })}</p> : null}
      </section>

      {detail.breakdown ? (
        <section aria-labelledby="breakdown-heading" className="space-y-2">
          <h3 id="breakdown-heading" className="text-base font-semibold">{t("detail.breakdown")}</h3>
          <table className="w-full text-sm">
            <tbody>
              <tr className="border-t border-line">
                <th scope="row" className="py-1 pe-2 text-start font-normal">{t("detail.breakdown.self")}</th>
                <td className="py-1">{selfContribution !== null ? t("detail.breakdown.points", { value: selfContribution.toFixed(2) }) : t("detail.breakdown.noData")}</td>
              </tr>
              {detail.breakdown.axes.map((child) => (
                <tr key={child.fieldId} className="border-t border-line">
                  <th scope="row" className="py-1 pe-2 text-start font-normal">{child.name}</th>
                  <td className="py-1">{child.contributionToParent !== null ? t("detail.breakdown.points", { value: child.contributionToParent.toFixed(2) }) : t("detail.breakdown.noData")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section aria-labelledby="setup-heading" className="space-y-2">
        <h3 id="setup-heading" className="text-base font-semibold">{t("detail.setup")}</h3>
        <p>{t("detail.setup.difficulty", { value: field.difficulty, ceiling: difficultyCeiling(field.difficulty).toFixed(1) })}</p>
        <p>{t("detail.setup.importance", { value: field.importanceWeight })}</p>
        <p className="font-medium">{t("detail.goal")}</p>
        <p className="whitespace-pre-wrap text-fg-muted">{field.goalText ?? t("detail.goal.none")}</p>
        <p className="font-medium">{t("detail.schedule")}</p>
        {weekly.length === 0 ? <p className="text-fg-muted">{t("detail.schedule.none")}</p> : (
          <ul className="text-fg-muted">
            {weekly.map((day) => (
              <li key={day.weekday}>{t("detail.schedule.day", { day: t(`weekday.${day.weekday}` as "weekday.0"), kind: day.kind === "expected" ? t("form.schedule.expected") : t("form.schedule.rest") })}</li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="trend-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="trend-heading" className="text-base font-semibold">{t("trend.title")}</h3>
          <div role="group" aria-label={t("trend.title")} className="flex gap-1">
            {GRANULARITIES.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={detail.granularity === g}
                onClick={() => onGranularity(g)}
                className={`inline-flex min-h-11 items-center rounded-md border border-line px-3 ${detail.granularity === g ? "bg-primary text-on-primary" : "bg-surface text-fg hover:bg-surface-muted"}`}
              >
                {t(`trend.${g}` as const)}
              </button>
            ))}
          </div>
        </div>
        <TrendChart trend={detail.trend} granularity={detail.granularity} range={detail.range} />
      </section>

      <ManualLogForm key={field.id} fields={logRows} today={today} onLogged={onChanged} />

      <section aria-labelledby="entries-heading" className="space-y-2">
        <h3 id="entries-heading" className="text-base font-semibold">{t("entries.title")}</h3>
        {detail.entries.length === 0 ? <p className="text-fg-muted">{t("entries.empty")}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <thead>
                <tr className="text-fg-muted">
                  {(["date", "assessment", "score", "expected", "status", "reason", "actions"] as const).map((col) => (
                    <th key={col} scope="col" className="py-1 pe-2 text-start font-medium">{t(`entries.col.${col}` as const)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detail.entries.map((entry) => (
                  <tr key={entry.id} className="border-t border-line align-top">
                    <td className="py-1 pe-2">{entry.localDate}</td>
                    <td className="py-1 pe-2">{assessmentText(entry)}</td>
                    <td className="py-1 pe-2">{entryScoreText(entry)}</td>
                    <td className="py-1 pe-2">{t(`expectation.${entry.expectation}` as const)}</td>
                    <td className="py-1 pe-2">{t(`status.${entry.status}` as const)}</td>
                    <td className="py-1 pe-2 text-fg-muted">{entry.reasoning}</td>
                    <td className="py-1"><EntryActions entry={entry} onChanged={onChanged} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {detail.entriesTotal > detail.entries.length ? <p className="text-sm text-fg-muted">{t("entries.more", { shown: detail.entries.length, total: detail.entriesTotal })}</p> : null}
      </section>

      <section aria-labelledby="history-heading" className="space-y-2">
        <h3 id="history-heading" className="text-base font-semibold">{t("history.title")}</h3>
        {(field.settingsHistory ?? []).length === 0 ? <p className="text-fg-muted">{t("history.empty")}</p> : (
          <ul className="space-y-1 text-sm">
            {(field.settingsHistory ?? []).map((revision) => (
              <li key={revision.id}>
                <span className="me-2 text-fg-muted">{revision.changedAt.slice(0, 10)}</span>
                {Object.keys(revision.after).map((key) => t("history.change", { key, before: String(revision.before[key] ?? ""), after: String(revision.after[key] ?? "") })).join("; ")}
              </li>
            ))}
          </ul>
        )}
      </section>

      <NotesSection key={`notes-${field.id}`} fieldId={field.id} notes={detail.notes} today={today} onChanged={onChanged} />
    </section>
  );
}
