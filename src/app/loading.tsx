import { t } from "@/lib/i18n/t";

export default function Loading() {
  return (
    <p role="status" className="animate-pulse py-16 text-center text-fg-muted">
      {t("route.loading")}
    </p>
  );
}
