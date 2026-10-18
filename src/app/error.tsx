"use client";
import { Button } from "@/components/ui/Button";
import { FormMessage } from "@/components/ui/FormMessage";
import { t } from "@/lib/i18n/t";

export default function RouteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="space-y-3 py-16 text-center">
      <FormMessage kind="error">{t("route.error")}</FormMessage>
      <Button variant="secondary" onClick={reset}>{t("route.retry")}</Button>
    </div>
  );
}
