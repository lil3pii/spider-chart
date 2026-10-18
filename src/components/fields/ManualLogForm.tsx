"use client";
import { useRef, useState, type FormEvent } from "react";
import type { Field } from "@/contracts/fields";
import type { ActivityResult } from "@/contracts/scoring";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

type Completion = "unknown" | "complete" | "partial" | "missed" | "excused";
type Row = { completion: Completion; partialRatio: string; excuseCategory: string };
type Props = { fields: { field: Field; depth: number }[]; today: string; onLogged: () => void };

const COMPLETIONS: Completion[] = ["unknown", "complete", "partial", "missed", "excused"];
const RATIOS = ["0.25", "0.5", "0.75"] as const;
const EXCUSES = ["none", "illness", "injury", "emergency", "fatigue", "other"] as const;

export function ManualLogForm({ fields, today, onLogged }: Props) {
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [description, setDescription] = useState("");
  const [day, setDay] = useState(today);
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [skipped, setSkipped] = useState<ActivityResult["skipped"]>([]);
  // One key per logical submission: kept across retries of the same data, dropped as soon as the data changes.
  const keyRef = useRef<string | null>(null);

  const rowOf = (id: string): Row => rows[id] ?? { completion: "unknown", partialRatio: "0.5", excuseCategory: "none" };
  function update(id: string, patch: Partial<Row>) {
    keyRef.current = null;
    setState("idle");
    setRows((current) => ({ ...current, [id]: { ...rowOf(id), ...patch } }));
  }
  const nameOf = (id: string) => fields.find((f) => f.field.id === id)?.field.name ?? "";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const items = fields.flatMap(({ field }) => {
      const row = rowOf(field.id);
      if (row.completion === "unknown") return [];
      return [{
        fieldId: field.id,
        completion: row.completion,
        ...(row.completion === "partial" ? { partialRatio: Number(row.partialRatio) } : {}),
        ...((row.completion === "missed" || row.completion === "excused") && row.excuseCategory !== "none" ? { excuseCategory: row.excuseCategory } : {}),
      }];
    });
    if (items.length === 0) {
      setMessage(t("log.nothing"));
      setState("error");
      return;
    }

    keyRef.current ??= crypto.randomUUID();
    setState("pending");
    const result = await callApi<ActivityResult>("/api/v1/activities", {
      ...jsonInit("POST", { localDate: day, description, items }),
      headers: { "content-type": "application/json", "idempotency-key": keyRef.current },
    });
    if (!result.ok) {
      setMessage(result.fieldErrors[0]?.message ?? result.detail ?? t("log.error"));
      setState("error");
      return;
    }
    keyRef.current = null;
    setSkipped(result.data.skipped);
    setRows({});
    setDescription("");
    setState("done");
    onLogged();
  }

  return (
    <section aria-labelledby="log-heading" className="space-y-3">
      <h3 id="log-heading" className="text-base font-semibold">{t("log.title")}</h3>
      <p className="text-fg-muted">{t("log.body")}</p>
      <form onSubmit={onSubmit} className="space-y-4">
        <TextInput id="log-description" label={t("log.description")} value={description} onChange={(e) => { keyRef.current = null; setDescription(e.target.value); }} required maxLength={300} />
        <TextInput id="log-date" type="date" label={t("log.date")} value={day} max={today} onChange={(e) => { keyRef.current = null; setDay(e.target.value); }} required />

        {fields.map(({ field, depth }) => {
          const row = rowOf(field.id);
          return (
            <fieldset key={field.id} className="rounded-md border border-line p-3" style={{ marginInlineStart: `${depth * 16}px` }}>
              <legend className="px-1 font-medium">{field.name}</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <SelectInput id={`log-c-${field.id}`} label={t("entries.col.assessment")} value={row.completion} onChange={(e) => update(field.id, { completion: e.target.value as Completion })}>
                  {COMPLETIONS.map((c) => <option key={c} value={c}>{t(`completion.${c}` as const)}</option>)}
                </SelectInput>
                {row.completion === "partial" ? (
                  <SelectInput id={`log-r-${field.id}`} label={t("log.partialRatio")} value={row.partialRatio} onChange={(e) => update(field.id, { partialRatio: e.target.value })}>
                    {RATIOS.map((r) => <option key={r} value={r}>{t("completion.partialRatio", { value: Number(r) * 100 })}</option>)}
                  </SelectInput>
                ) : null}
                {row.completion === "missed" || row.completion === "excused" ? (
                  <SelectInput id={`log-e-${field.id}`} label={t("log.excuse")} value={row.excuseCategory} onChange={(e) => update(field.id, { excuseCategory: e.target.value })}>
                    {EXCUSES.map((x) => <option key={x} value={x}>{t(`excuse.${x}` as const)}</option>)}
                  </SelectInput>
                ) : null}
              </div>
            </fieldset>
          );
        })}

        {state === "error" ? <FormMessage kind="error">{message || t("log.error")}</FormMessage> : null}
        {state === "done" ? <FormMessage kind="success">{t("log.success")}</FormMessage> : null}
        {state === "done" && skipped.length > 0 ? (
          <div>
            <p className="font-medium">{t("log.skipped")}</p>
            <ul className="list-disc ps-5 text-fg-muted">
              {skipped.map((s) => <li key={s.fieldId}>{t(`log.skipped.${s.reason}` as const, { name: nameOf(s.fieldId) })}</li>)}
            </ul>
          </div>
        ) : null}
        <Button type="submit" disabled={state === "pending"}>{state === "pending" ? t("log.submitting") : t("log.submit")}</Button>
      </form>
    </section>
  );
}
