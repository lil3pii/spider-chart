"use client";
import { useCallback, useEffect, useState } from "react";
import type { Paginated } from "@/contracts/common";
import type { Field, fieldSchema } from "@/contracts/fields";
import type { RadarResponse } from "@/contracts/scoring";
import { RadarChart } from "@/components/chart/RadarChart";
import { FieldForm } from "@/components/fields/FieldForm";
import { FieldSidebar } from "@/components/fields/FieldSidebar";
import { Button } from "@/components/ui/Button";
import { FormMessage } from "@/components/ui/FormMessage";
import { PlaceholderPanel } from "@/components/ui/PlaceholderPanel";
import { callApi } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

type FormState = null | { mode: "create"; parentId: string | null } | { mode: "edit"; field: Field };
type Load = { status: "loading" } | { status: "error" } | { status: "ready"; fields: Field[]; radar: RadarResponse };

export function Workspace() {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [archiveError, setArchiveError] = useState(false);

  const refresh = useCallback(async () => {
    const [fields, radar] = await Promise.all([
      callApi<Paginated<typeof fieldSchema>>("/api/v1/fields?limit=100"),
      callApi<RadarResponse>("/api/v1/chart/radar"),
    ]);
    if (fields.ok && radar.ok) setLoad({ status: "ready", fields: fields.data.items as Field[], radar: radar.data });
    else setLoad({ status: "error" });
  }, []);

  useEffect(() => {
    // Initial fetch on mount. State is only set after the awaited responses, never synchronously.
    void refresh();
  }, [refresh]);

  async function archive(field: Field) {
    if (!window.confirm(t("fields.archive.confirm", { name: field.name }))) return;
    setArchiveError(false);
    const result = await callApi<void>(`/api/v1/fields/${field.id}?mode=archive`, { method: "DELETE" });
    if (!result.ok) {
      setArchiveError(true);
      return;
    }
    if (selectedId === field.id) setSelectedId(null);
    await refresh();
  }

  function saved() {
    setForm(null);
    void refresh();
  }

  const fields = load.status === "ready" ? load.fields : [];

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_20rem] xl:grid-cols-[22rem_1fr_24rem]">
      <section className="rounded-lg border border-line bg-surface p-4 md:col-span-2 xl:order-2 xl:col-span-1" aria-labelledby="chart-heading">
        <h2 id="chart-heading" className="mb-3 text-lg font-semibold">{t("chart.title")}</h2>

        {form ? (
          <div className="mb-4">
            {form.mode === "create" ? (
              <FieldForm mode="create" fields={fields} parentId={form.parentId} onSaved={saved} onCancel={() => setForm(null)} />
            ) : (
              <FieldForm mode="edit" fields={fields} field={form.field} onSaved={saved} onCancel={() => setForm(null)} />
            )}
          </div>
        ) : null}

        {load.status === "loading" ? (
          <p role="status" className="animate-pulse py-16 text-center text-fg-muted">{t("chart.loading")}</p>
        ) : null}

        {load.status === "error" ? (
          <div className="space-y-3 py-8 text-center">
            <FormMessage kind="error">{t("chart.error")}</FormMessage>
            <Button variant="secondary" onClick={() => { setLoad({ status: "loading" }); void refresh(); }}>{t("chart.retry")}</Button>
          </div>
        ) : null}

        {load.status === "ready" && load.fields.length === 0 ? (
          <div className="space-y-3 py-8 text-center">
            <h3 className="text-base font-semibold">{t("chart.empty.title")}</h3>
            <p className="mx-auto max-w-md text-fg-muted">{t("chart.empty.body")}</p>
            <Button onClick={() => setForm({ mode: "create", parentId: null })}>{t("chart.empty.cta")}</Button>
          </div>
        ) : null}

        {load.status === "ready" && load.fields.length > 0 ? (
          <>
            {load.radar.axes.length < 3 ? <p className="mb-2 text-fg-muted">{t("chart.fewAxes")}</p> : null}
            {load.radar.axes.every((axis) => axis.rollupScore === null) ? <p className="mb-2 text-fg-muted">{t("chart.noScores")}</p> : null}
            <RadarChart axes={load.radar.axes} selectedId={selectedId} onSelect={setSelectedId} />
          </>
        ) : null}
      </section>

      <div className="space-y-2 xl:order-1">
        {load.status === "error" ? <FormMessage kind="error">{t("fields.loadError")}</FormMessage> : null}
        {archiveError ? <FormMessage kind="error">{t("fields.archive.error")}</FormMessage> : null}
        <FieldSidebar
          fields={fields}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onAdd={(parentId) => setForm({ mode: "create", parentId })}
          onEdit={(field) => setForm({ mode: "edit", field })}
          onArchive={archive}
        />
      </div>

      <PlaceholderPanel className="xl:order-3" title={t("home.chat.title")} body={t("home.chat.body")} phase={6} />
    </div>
  );
}
