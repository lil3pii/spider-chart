"use client";
// Replays the guided tour. The tour is recorded as seen once it is finished or dismissed, so without this
// there would be no way back to it — and no way to re-read a step you skipped past too quickly.
//
// The replay has to happen on the workspace, not here. Every step points at a control that only exists there
// (the chart, the jump strip, the field list), so opening the tour in Settings gave the user a two-step tour
// that closed on the first click. Navigating with ?tour=1 puts the tour back where it was designed to run.
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { t } from "@/lib/i18n/t";

export function TourSettings() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <section className="rounded-lg border border-line bg-surface p-4" aria-labelledby="tour-heading">
      <h2 id="tour-heading" className="text-lg font-semibold">{t("tour.settings.title")}</h2>
      <p className="mt-1 text-sm text-fg-muted">{t("tour.settings.body")}</p>
      <button
        type="button"
        data-tour="replay"
        disabled={pending}
        onClick={() => startTransition(() => router.push("/?tour=1"))}
        className="mt-3 inline-flex min-h-11 items-center rounded-md border border-line bg-surface-raised px-4 font-medium hover:bg-surface-muted disabled:opacity-60"
      >
        {t("tour.settings.replay")}
      </button>
    </section>
  );
}
