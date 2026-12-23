"use client";
// Fast path into any field. The sidebar already lists every field, but it sits at the top of a page that can
// be several screens tall, so reaching a field meant scrolling back up first. This strip is sticky: it stays
// reachable once the user has scrolled past it and collapses out of the way again at the top of the page.
// It is deliberately a control surface only — no scores, no second source of truth.
import { useState } from "react";
import type { Field } from "@/contracts/fields";
import { t } from "@/lib/i18n/t";

type Props = {
  fields: Field[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function FieldQuickBar({ fields, selectedId, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  // Top-level fields first; children keep their sidebar order so the two surfaces agree.
  const ordered = [...fields].sort((a, b) => (a.depth - b.depth) || (a.sortOrder - b.sortOrder));
  if (ordered.length === 0) return null;

  return (
    <div className="quick-bar" data-tour="quickbar" role="region" aria-label={t("quickbar.label")}>
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <span className="shrink-0 pe-1 text-xs font-medium uppercase tracking-wider text-fg-muted">{t("quickbar.jump")}</span>
        {ordered.map((field) => {
          const active = selectedId === field.id;
          return (
            <button
              key={field.id}
              type="button"
              className="chip shrink-0"
              aria-pressed={active}
              onClick={() => onSelect(field.id)}
              title={field.name}
            >
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: field.color, boxShadow: active ? `0 0 8px ${field.color}` : undefined }} />
              <span className={field.depth > 0 ? "opacity-80" : ""} style={field.depth > 0 ? { paddingInlineStart: `${field.depth * 6}px` } : undefined}>
                {field.name}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          className="chip ms-auto shrink-0"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t("quickbar.hide") : t("quickbar.show")}
        </button>
      </div>

      {open ? (
        <div className="mt-2 grid grid-cols-1 gap-1.5 border-t border-line pt-2 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((field) => (
            <button key={field.id} type="button" className="chip justify-start" aria-pressed={selectedId === field.id} onClick={() => onSelect(field.id)}>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: field.color }} />
              <span className="truncate">{field.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
