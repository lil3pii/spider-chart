"use client";
import { useState, type FormEvent } from "react";
import type { ScoreEntry } from "@/contracts/scoring";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

type Completion = "complete" | "partial" | "missed" | "excused";
const COMPLETIONS: Completion[] = ["complete", "partial", "missed", "excused"];
const RATIOS = ["0.25", "0.5", "0.75"] as const;
const EXCUSES = ["none", "illness", "injury", "emergency", "fatigue", "other"] as const;
const REVIEWABLE = ["confirmed", "flagged", "excused"];

/** Review actions for one recorded score. Nothing is edited in place: the server supersedes or marks the entry. */
export function EntryActions({ entry, onChanged }: { entry: ScoreEntry; onChanged: () => void }) {
  const [correcting, setCorrecting] = useState(false);
  const [completion, setCompletion] = useState<Completion>(entry.completion === "unknown" ? "complete" : (entry.completion as Completion));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!REVIEWABLE.includes(entry.status)) return null;

  async function post(path: "flag" | "reject") {
    if (path === "reject" && !window.confirm(t("score.reject.confirm"))) return;
    setBusy(true);
    setError("");
    const result = await callApi<ScoreEntry>(`/api/v1/scores/${entry.id}/${path}`, jsonInit("POST", {}));
    setBusy(false);
    if (!result.ok) return setError(t("score.error"));
    onChanged();
  }

  async function correct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const excuse = String(data.get("excuse") ?? "none");
    setBusy(true);
    setError("");
    const result = await callApi<ScoreEntry>(`/api/v1/scores/${entry.id}`, jsonInit("PATCH", {
      completion,
      ...(completion === "partial" ? { partialRatio: Number(data.get("ratio")) } : {}),
      ...((completion === "missed" || completion === "excused") && excuse !== "none" ? { excuseCategory: excuse } : {}),
      reason: String(data.get("reason") ?? ""),
    }));
    setBusy(false);
    if (!result.ok) return setError(result.fieldErrors[0]?.message ?? t("score.error"));
    setCorrecting(false);
    onChanged();
  }

  if (correcting) {
    return (
      <form onSubmit={correct} className="min-w-64 space-y-2 rounded-md border border-line p-2" aria-label={t("score.correct.title")}>
        <SelectInput id={`c-${entry.id}`} label={t("entries.col.assessment")} value={completion} onChange={(e) => setCompletion(e.target.value as Completion)}>
          {COMPLETIONS.map((c) => <option key={c} value={c}>{t(`completion.${c}` as const)}</option>)}
        </SelectInput>
        {completion === "partial" ? (
          <SelectInput id={`r-${entry.id}`} name="ratio" label={t("log.partialRatio")} defaultValue="0.5">
            {RATIOS.map((r) => <option key={r} value={r}>{t("completion.partialRatio", { value: Number(r) * 100 })}</option>)}
          </SelectInput>
        ) : null}
        {completion === "missed" || completion === "excused" ? (
          <SelectInput id={`e-${entry.id}`} name="excuse" label={t("log.excuse")} defaultValue={entry.excuseCategory ?? "none"}>
            {EXCUSES.map((x) => <option key={x} value={x}>{t(`excuse.${x}` as const)}</option>)}
          </SelectInput>
        ) : null}
        <TextInput id={`why-${entry.id}`} name="reason" label={t("score.correct.reason")} required maxLength={500} />
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{t("score.correct.save")}</Button>
          <Button variant="secondary" onClick={() => setCorrecting(false)}>{t("score.cancel")}</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap gap-1">
      {entry.status === "confirmed" ? <Button variant="secondary" disabled={busy} onClick={() => post("flag")}>{t("score.flag")}</Button> : null}
      <Button variant="secondary" disabled={busy} onClick={() => setCorrecting(true)}>{t("score.correct")}</Button>
      <Button variant="secondary" disabled={busy} onClick={() => post("reject")}>{t("score.reject")}</Button>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </div>
  );
}
