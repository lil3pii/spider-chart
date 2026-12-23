"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Field } from "@/contracts/fields";
import type { TaskTickStyle } from "@/contracts/account";
import type { RadarResponse } from "@/contracts/scoring";
import { RadarChart } from "@/components/chart/RadarChart";
import { StrengthsWeaknesses } from "@/components/chart/StrengthsWeaknesses";
import { FieldDetailPanel } from "@/components/fields/FieldDetailPanel";
import { FieldForm } from "@/components/fields/FieldForm";
import { FieldQuickBar } from "@/components/fields/FieldQuickBar";
import { FieldSidebar } from "@/components/fields/FieldSidebar";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { FormMessage } from "@/components/ui/FormMessage";
import { ChatPanel, type ChatState } from "@/components/chat/ChatPanel";
import { GuidedTour } from "@/components/tour/GuidedTour";
import { DailyTasksDialog } from "@/components/tasks/DailyTasksDialog";
import type { TourLanguage } from "@/lib/tour/copy";
import type { DetailData } from "@/components/workspace/types";
import { callApi } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";
import type { Granularity } from "@/lib/scoring";

type FormState = null | { mode: "create"; parentId: string | null } | { mode: "edit"; field: Field };
type MobilePanel = "none" | "fields" | "chat";

type Props = {
  fields: Field[];
  radar: RadarResponse;
  /** Field whose subfields the chart shows; null = top level. */
  parentId: string | null;
  selectedId: string | null;
  granularity: Granularity;
  today: string;
  detail: DetailData | null;
  chat: ChatState;
  reducedMotion: "system" | "on" | "off";
  /** Daily-tasks appearance: the tick mark that lands on the box and the heart colour. */
  tickStyle: TaskTickStyle;
  heartColor: string;
  /** Language of the guided tour, and whether it still needs to be offered. */
  tourLanguage: TourLanguage;
  tourPending: boolean;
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
 * component holds only transient UI state (the open form, the mobile panel). After a change it asks the server
 * to re-render. Below md the sidebar and chat live in a Drawer; from md up they render inline (Phase 8).
 */
export function Workspace({ fields, radar, parentId, selectedId, granularity, today, detail, chat, reducedMotion, tickStyle, heartColor, tourLanguage, tourPending }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(null);
  const [archiveError, setArchiveError] = useState(false);
  const [panel, setPanel] = useState<MobilePanel>("none");

  function go(next: { parent?: string | null; field?: string | null; granularity?: Granularity }) {
    // Any navigation (chart level, selection) also closes the mobile panel: state changes during the
    // event, not in an effect (react-hooks/set-state-in-effect, same constraint as decision D-38).
    setPanel("none");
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
  // The key makes a level change remount the chart block, which plays the level-in crossfade.
  const levelKey = parentId ?? "root";

  const sidebar = (
    <FieldSidebar
      fields={fields}
      selectedId={selectedId}
      onSelect={select}
      onAdd={(parent) => setForm({ mode: "create", parentId: parent })}
      onEdit={(field) => setForm({ mode: "edit", field })}
      onArchive={archive}
    />
  );

  return (
    <div className="grid grid-cols-1 gap-4 pb-16 md:pb-0 md:grid-cols-[1fr_18rem] xl:grid-cols-[17rem_minmax(0,1fr)_19rem]" aria-busy={pending}>
      {/* Offered once, on first arrival. It is skipped entirely for an explicit conversation link, so a
          returning user opening a specific chat is never interrupted. */}
      {tourPending ? <GuidedTour language={tourLanguage} /> : null}
      <div className="space-y-4 md:col-span-2 xl:order-2 xl:col-span-1">
        {/* Jump-to-field strip: sticky, so the chart never has to be scrolled to before a field is opened. */}
        <FieldQuickBar fields={fields} selectedId={selectedId} onSelect={select} />

        <section data-tour="chart" className="float-panel relative rounded-lg border border-line bg-surface p-4" aria-labelledby="chart-heading">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="chart-heading" className="text-lg font-semibold">{t("chart.title")}</h2>
            <div className="flex flex-wrap items-center gap-2">
              {pending ? <p role="status" className="text-sm text-fg-muted">{t("status.updating")}</p> : null}
              <DailyTasksDialog today={today} tickStyle={tickStyle} heartColor={heartColor} />
            </div>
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
            <div key={levelKey} className="animate-level">
              {radar.axes.length < 3 ? <p className="mb-2 text-fg-muted">{t("chart.fewAxes")}</p> : null}
              {radar.axes.every((axis) => axis.rollupScore === null) ? <p className="mb-2 text-fg-muted">{t("chart.noScores")}</p> : null}
              <RadarChart
                axes={radar.axes}
                selectedId={selectedId}
                onSelect={select}
                reducedMotion={reducedMotion}
                scaleMax={radar.scaleMax}
                baseline={radar.baseline}
              />
              {radar.axes.length > 1 ? <StrengthsWeaknesses axes={radar.axes} /> : null}
            </div>
          )}
        </section>

        {detail ? (
          <div className="reveal">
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
          </div>
        ) : null}
      </div>

      <div className="hidden space-y-2 md:block xl:order-1">
        {archiveError ? <FormMessage kind="error">{t("fields.archive.error")}</FormMessage> : null}
        {sidebar}
      </div>

      <div data-tour="chat" className="hidden md:block xl:order-3">
        <div className="sticky top-2">
          <ChatPanel chat={chat} />
        </div>
      </div>

      {/* Mobile panel switcher (Phase 8): the sidebar and the chat live in a Drawer below md. */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex justify-center gap-2 border-t border-line bg-surface p-2 md:hidden">
        <Button variant={panel === "fields" ? "primary" : "secondary"} onClick={() => setPanel(panel === "fields" ? "none" : "fields")}>
          {t("drawer.openFields")}
        </Button>
        <Button variant={panel === "chat" ? "primary" : "secondary"} onClick={() => setPanel(panel === "chat" ? "none" : "chat")}>
          {t("drawer.openChat")}
        </Button>
      </div>

      <Drawer open={panel === "fields"} onClose={() => setPanel("none")} label={t("fields.title")}>
        {archiveError ? <FormMessage kind="error">{t("fields.archive.error")}</FormMessage> : null}
        {sidebar}
      </Drawer>
      <Drawer open={panel === "chat"} onClose={() => setPanel("none")} label={t("chat.title")}>
        <ChatPanel chat={chat} />
      </Drawer>
    </div>
  );
}
