"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { t } from "@/lib/i18n/t";

type Props = { open: boolean; onClose: () => void; label: string; children: ReactNode };

/**
 * Mobile panel for the field sidebar and the chat (Phase 8): slides in from the start edge, closes
 * on Escape or backdrop tap, moves focus to its close button, and is skipped entirely on md+ where
 * the panels render inline. Animation is disabled by the reduced-motion rules in tokens.css.
 */
export function Drawer({ open, onClose, label, children }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label={label}>
      <button
        type="button"
        aria-label={t("drawer.close")}
        className="absolute inset-0 w-full animate-[fade-in_180ms_ease-out] bg-black/40"
        onClick={onClose}
      />
      <div className="absolute inset-y-0 start-0 flex w-[min(21rem,88vw)] flex-col gap-2 overflow-y-auto border-e border-line bg-surface p-3 shadow-xl animate-[slide-in_220ms_ease-out]">
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="self-end rounded-md px-3 py-2 text-sm text-fg-muted hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {t("drawer.close")}
        </button>
        {children}
      </div>
    </div>
  );
}
