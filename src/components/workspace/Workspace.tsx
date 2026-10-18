"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Field } from "@/contracts/fields";
import type { RadarResponse } from "@/contracts/scoring";
import { RadarChart } from "@/components/chart/RadarChart";
import { FieldDetailPanel } from "@/components/fields/FieldDetailPanel";
import { FieldForm } from "@/components/fields/FieldForm";
import { FieldSidebar } from "@/components/fields/FieldSidebar";
import { Button } from "@/components/ui/Button";
import { FormMessage } from "@/components/ui/FormMessage";
import { PlaceholderPanel } from "@/components/ui/PlaceholderPanel";
import type { DetailData } from "@/components/workspace/types";
import { callApi } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";
import type { Granularity } from "@/lib/scoring";

type FormState = null | { mode: "create"; parentId: string | null } | { mode: "edit"; field: Field };

type Props = {
  fields: Field[];
  radar: RadarResponse;
  /** Field whose subfields the chart shows; null = top level. */
  parentId: string | null;
  selectedId: string | null;
  granularity: Granularity;
  today: string;
  detail: DetailData | null;
};

function ancestorsOf(fields: Field[], id: string | null): Field[] {
  const chain: Field[] = [];
  let cursor = id ? fields.find((f) => f.id === id) : undefined;
  while (cursor && chain.length < 10) {
    chain.unshift(cursor);
    const parent: string | null = cursor.parentId;
    cursor = parent ? fields.find((f) => f.id === parent) : undefined;
  }
  return chain;
}

/**
 * Chart level, selection and granularity live in the URL, and data is loaded by the server component, so this
 * component holds only transient UI state (the open form). After a change it asks the server to re-render.
 */
export function Workspace({ fields, radar, parentId, selectedId, granularity, today, detail }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(null);
  const [archiveError, setArchiveError] = useState(false);

  function go(next: { parent?: string | null; field?: string | null; granularity?: Granularity }) {
    const query = new URLSearchParams();
    const parent = next.parent === undefined ? parentId : next.parent;
    const field = next.field === undefined ? selectedId : next.field;
    if (parent) query.set("parent", parent);
    if (field) query.set("field", field);
    const g = next.granularity ?? granularity;
    if (g !== "day") query.set("granularity", g);
    const qs = query.toString();
    startTransition(() => router.push(qs ? `/?${qs}` : "/"));
  }

  const refresh = () => startTransition(() => router.refresh());

  function select(id: string) {
    const target = fields.find((f) => f.id === id);
    go({ field: id, parent: target?.parentId ?? null });
  }

  async function archive(field: Field) {
    if (!window.confirm(t("fields.archive.confirm", { name: field.name }))) return;
    setArchiveError(false);
    const result = await callApi<void>(`/api/v1/fields/${field.id}?mode=archive`, { method: "DELETE" });
    if (!result.ok) return setArchiveError(true);
    if (selectedId === field.id) go({ field: null, parent: parentId === field.id ? null : parentId });
    else refresh();
  }

  function saved() {
    setForm(null);
    refresh();
  }

  const crumbs = ancestorsOf(fields, parentId);
  const selectedAxis = detail ? radar.axes.find((a) => a.fieldId === detail.field.id) ?? null : null;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_20rem] xl:grid-cols-[22rem_1fr_24rem]" aria-busy={pending}>
      <div className="space-y-4 md:col-span-2 xl:order-2 xl:col-span-1">
        <section className="rounded-lg border border-line bg-surface p-4" aria-labelledby="chart-heading">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="chart-heading" className="text-lg font-semibold">{t("chart.title")}</h2>
            {pending ? <p role="status" className="text-sm text-fg-muted">{t("status.updating")}</p> : null}
          </div>

          <nav aria-label={t("crumb.label")} className="mb-3 flex flex-wrap items-center gap-1 text-sm">
            <button type="button" className="inline-flex min-h-11 items-center rounded-md px-2 text-primary underline" onClick={() => go({ parent: null })}>{t("crumb.root")}</button>
            {crumbs.map((crumb) => (
              <span key={crumb.id} className="flex items-center gap-1">
                <span aria-hidden="true">/</span>
                <button type="button" className="inline-flex min-h-11 items-center rounded-md px-2 text-primary underline" onClick={() => go({ parent: crumb.id })}>{crumb.name}</button>
              </span>
            ))}
          </nav>

          {form ? (
            <div className="mb-4">
              {form.mode === "create" ? (
                <FieldForm mode="create" fields={fields} parentId={form.parentId} onSaved={saved} onCancel={() => setForm(null)} />
              ) : (
                <FieldForm mode="edit" fields={fields} field={form.field} onSaved={saved} onCancel={() => setForm(null)} />
              )}
            </div>
          ) : null}

          {fields.length === 0 ? (
            <div className="space-y-3 py-8 text-center">
              <h3 className="text-base font-semibold">{t("chart.empty.title")}</h3>
              <p className="mx-auto max-w-md text-fg-muted">{t("chart.empty.body")}</p>
              <Button onClick={() => setForm({ mode: "create", parentId: null })}>{t("chart.empty.cta")}</Button>
            </div>
          ) : (
            <>
              {radar.axes.length < 3 ? <p className="mb-2 text-fg-muted">{t("chart.fewAxes")}</p> : null}
              {radar.axes.every((axis) => axis.rollupScore === null) ? <p className="mb-2 text-fg-muted">{t("chart.noScores")}</p> : null}
              <RadarChart axes={radar.axes} selectedId={selectedId} onSelect={select} />
            </>
          )}
        </section>

        {detail ? (
          <FieldDetailPanel
            key={detail.field.id}
            detail={detail}
            fields={fields}
            axis={selectedAxis}
            today={today}
            onGranularity={(g) => go({ granularity: g })}
            onOpenSub={() => go({ parent: detail.field.id })}
            onEdit={() => setForm({ mode: "edit", field: fields.find((f) => f.id === detail.field.id) ?? detail.field })}
            onArchive={() => archive(detail.field)}
            onClose={() => go({ field: null })}
            onChanged={refresh}
          />
        ) : null}
      </div>

      <div className="space-y-2 xl:order-1">
        {archiveError ? <FormMessage kind="error">{t("fields.archive.error")}</FormMessage> : null}
        <FieldSidebar
          fields={fields}
          selectedId={selectedId}
          onSelect={select}
          onAdd={(parent) => setForm({ mode: "create", parentId: parent })}
          onEdit={(field) => setForm({ mode: "edit", field })}
          onArchive={archive}
        />
      </div>

      <PlaceholderPanel className="xl:order-3" title={t("home.chat.title")} body={t("home.chat.body")} phase={6} />
    </div>
  );
}
