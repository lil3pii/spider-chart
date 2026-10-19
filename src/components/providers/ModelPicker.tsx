"use client";
import { useState } from "react";
import type { Paginated } from "@/contracts/common";
import type { Connection, NormalizedModel, modelSchema } from "@/contracts/providers";
import { Button } from "@/components/ui/Button";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

type Breadth = Connection["contextBreadth"];
const BREADTHS: Breadth[] = ["current_conversation", "memory_summary", "broader_relevant"];
const PAGE_SIZE = 100;

type Props = { connection: Connection; hasOtherDefault: boolean; onDone: () => void; onCancel: () => void };

function priceText(model: NormalizedModel): string {
  return model.isFree === true ? t("models.free") : model.isFree === false ? t("models.paid") : t("models.priceUnknown");
}

export function ModelPicker({ connection, hasOtherDefault, onDone, onCancel }: Props) {
  const [models, setModels] = useState<NormalizedModel[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [freeOnly, setFreeOnly] = useState(false);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState(connection.defaultModelId ?? "");
  const [breadth, setBreadth] = useState<Breadth>(connection.contextBreadth);
  const [ack, setAck] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "saving" | "error">("idle");
  const [error, setError] = useState("");

  async function load(nextPage: number, options: { refresh?: boolean; freeOnly?: boolean } = {}) {
    const free = options.freeOnly ?? freeOnly;
    setState("loading");
    const query = new URLSearchParams({ connectionId: connection.id, page: String(nextPage), limit: String(PAGE_SIZE), freeOnly: String(free) });
    if (options.refresh) query.set("refresh", "true");
    const result = await callApi<Paginated<typeof modelSchema>>(`/api/v1/providers/models?${query.toString()}`);
    if (!result.ok) {
      setError(t("models.error"));
      setState("error");
      return;
    }
    const items = result.data.items as NormalizedModel[];
    setModels((current) => (nextPage === 1 || !current ? items : [...current, ...items]));
    setTotal(result.data.total);
    setPage(nextPage);
    setState("idle");
  }

  async function save() {
    setState("saving");
    const result = await callApi<Connection>("/api/v1/providers/default", jsonInit("PUT", {
      connectionId: connection.id, modelId: selected, contextBreadth: breadth, acknowledgedSwitchNotice: ack,
    }));
    if (!result.ok) {
      setError(result.fieldErrors[0]?.message ?? t("default.error"));
      setState("error");
      return;
    }
    onDone();
  }

  const visible = (models ?? []).filter((m) => `${m.displayName} ${m.modelId}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const canSave = selected !== "" && (!hasOtherDefault || ack) && state !== "saving";

  return (
    <div className="mt-3 space-y-3 rounded-md border border-line p-3">
      {models === null ? (
        <Button onClick={() => load(1)} disabled={state === "loading"}>{state === "loading" ? t("models.loading") : t("models.choose")}</Button>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1">
              <span className="block font-medium">{t("models.filter")}</span>
              <input value={filter} onChange={(e) => setFilter(e.target.value)} className="mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-3" />
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={freeOnly} onChange={(e) => { setFreeOnly(e.target.checked); void load(1, { freeOnly: e.target.checked }); }} className="h-5 w-5" />
              {t("models.freeOnly")}
            </label>
            <Button variant="secondary" onClick={() => load(1, { refresh: true })} disabled={state === "loading"}>{t("models.refresh")}</Button>
          </div>
          {freeOnly ? <p className="text-sm text-fg-muted">{t("models.freeWarning")}</p> : null}

          <fieldset className="max-h-72 overflow-auto rounded-md border border-line">
            <legend className="sr-only">{t("models.choose")}</legend>
            {visible.map((model) => (
              <label key={model.modelId} className="flex min-h-11 cursor-pointer items-start gap-2 border-b border-line px-3 py-2 last:border-b-0 hover:bg-surface-muted">
                <input type="radio" name={`model-${connection.id}`} value={model.modelId} checked={selected === model.modelId} onChange={() => setSelected(model.modelId)} className="mt-1 h-5 w-5" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{model.displayName}</span>
                  <span className="block truncate text-sm text-fg-muted">{model.modelId}</span>
                  <span className="block text-sm text-fg-muted">
                    {priceText(model)}
                    {model.maxContext ? <span className="ms-2">{t("models.context", { size: model.maxContext.toLocaleString("en-US") })}</span> : null}
                  </span>
                  <span className="block text-sm text-fg-muted">{t(`models.structured.${model.structuredOutput}` as const)}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <p className="text-sm text-fg-muted">{t("models.shown", { shown: models.length, total })}</p>
          {models.length < total ? <Button variant="secondary" onClick={() => load(page + 1)} disabled={state === "loading"}>{t("models.loadMore")}</Button> : null}

          <fieldset className="space-y-1">
            <legend className="font-medium">{t("default.breadth")}</legend>
            {BREADTHS.map((b) => (
              <label key={b} className="flex min-h-11 items-center gap-2">
                <input type="radio" name={`breadth-${connection.id}`} checked={breadth === b} onChange={() => setBreadth(b)} className="h-5 w-5" />
                {t(`default.breadth.${b}` as const)}
              </label>
            ))}
          </fieldset>

          {hasOtherDefault ? (
            <div className="space-y-2 rounded-md bg-surface-muted p-3">
              <p>{t("default.switchNotice")}</p>
              <label className="flex min-h-11 items-center gap-2 font-medium">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="h-5 w-5" />
                {t("default.switchAck")}
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button onClick={save} disabled={!canSave}>{state === "saving" ? t("default.saving") : t("default.save")}</Button>
            <Button variant="secondary" onClick={onCancel}>{t("connection.cancel")}</Button>
          </div>
        </>
      )}
      {state === "error" ? <FormMessage kind="error">{error}</FormMessage> : null}
      {models === null ? <Button variant="secondary" onClick={onCancel}>{t("connection.cancel")}</Button> : null}
    </div>
  );
}
