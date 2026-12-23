"use client";
import { useState } from "react";
import type { Field } from "@/contracts/fields";
import { buildTree, flattenTree } from "@/lib/fields/tree";
import { t } from "@/lib/i18n/t";

type Props = {
  fields: Field[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: (parentId: string | null) => void;
  onEdit: (field: Field) => void;
  onArchive: (field: Field) => void;
};

const actionClass =
  "inline-flex min-h-11 items-center rounded-md px-2 text-sm text-primary hover:bg-surface-muted focus-visible:bg-surface-muted";

export function FieldSidebar({ fields, selectedId, onSelect, onAdd, onEdit, onArchive }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const rows = flattenTree(buildTree(fields));
  return (
    <section className="rounded-lg border border-line bg-surface p-4" aria-labelledby="fields-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="fields-heading" className="text-lg font-semibold">{t("fields.title")}</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-expanded={!collapsed}
            aria-controls="fields-list"
            className="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-fg-muted hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {collapsed ? t("sidebar.expand") : t("sidebar.collapse")}
          </button>
          <button type="button" data-tour="add-field" onClick={() => onAdd(null)} className="inline-flex min-h-11 items-center rounded-md bg-primary px-3 font-medium text-on-primary hover:opacity-90">
            {t("fields.add")}
          </button>
        </div>
      </div>

      {/* Collapse animates the row track; content keeps its layout (no display flip, no jump). */}
      <div id="fields-list" className={`grid transition-[grid-template-rows] duration-200 ${collapsed ? "grid-rows-[0fr]" : "grid-rows-[1fr]"}`}>
        <div className="min-h-0 overflow-hidden">
          {rows.length === 0 ? <p className="mt-3 text-fg-muted">{t("fields.empty")}</p> : null}

          <ul className="mt-3 space-y-1">
            {rows.map(({ field, depth }) => (
              <li
                key={field.id}
                className={`rounded-md ${selectedId === field.id ? "border-s-4 bg-surface-muted" : "border-s-4 border-transparent"}`}
                style={selectedId === field.id ? { borderInlineStartColor: "hsl(var(--accent))", paddingInlineStart: `${depth * 16}px` } : { paddingInlineStart: `${depth * 16}px` }}
              >
                <div className="flex flex-col gap-0.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => onSelect(field.id)}
                    aria-label={t("fields.select", { name: field.name })}
                    aria-pressed={selectedId === field.id}
                    className="flex min-h-9 w-full min-w-0 items-center gap-2 rounded-md px-2 text-start hover:bg-surface-muted"
                  >
                    <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ background: field.color }} />
                    <span className="min-w-0 flex-1 truncate">{field.name}</span>
                    <span className="shrink-0 text-xs text-fg-muted">{t("fields.difficultyBadge", { value: field.difficulty })}</span>
                  </button>
                  {/* Actions wrap onto their own line instead of overlapping the name on narrow sidebars. */}
                  <div className="flex flex-wrap items-center gap-0.5 ps-1">
                    <button type="button" className={`${actionClass} min-h-8 px-1.5 text-xs`} onClick={() => onAdd(field.id)} aria-label={t("fields.addChild", { name: field.name })}>
                      {t("action.addChild")}
                    </button>
                    <button type="button" className={`${actionClass} min-h-8 px-1.5 text-xs`} onClick={() => onEdit(field)} aria-label={t("fields.edit", { name: field.name })}>
                      {t("action.edit")}
                    </button>
                    <button type="button" className={`${actionClass} min-h-8 px-1.5 text-xs`} onClick={() => onArchive(field)} aria-label={t("fields.archive", { name: field.name })}>
                      {t("action.archive")}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
