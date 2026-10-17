import type { ReactNode } from "react";
import { t } from "@/lib/i18n/t";

type Props = {
  title: string;
  body: string;
  phase: number;
  children?: ReactNode;
  className?: string;
};

/** Honest placeholder: states plainly that the feature does not exist yet (Master Prompt 0.8). */
export function PlaceholderPanel({ title, body, phase, children, className = "" }: Props) {
  return (
    <section
      className={`rounded-lg border border-line bg-surface p-4 ${className}`}
      aria-labelledby={`panel-${phase}-${title}`}
    >
      <h2 id={`panel-${phase}-${title}`} className="text-lg font-semibold text-fg">
        {title}
      </h2>
      <p className="mt-2 text-fg">{body}</p>
      <p className="mt-3 text-sm text-fg-muted">{t("placeholder.status", { phase })}</p>
      {children}
    </section>
  );
}
